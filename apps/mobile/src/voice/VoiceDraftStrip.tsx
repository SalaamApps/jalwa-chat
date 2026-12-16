import saveDraft from '@jalwa/client/writes/saveDraft'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { useEffect, useRef, useState } from 'react'
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native'

import adtsLengthOf from './adtsLengthOf.ts'
import { deleteRecording, type Recording } from './useVoiceRecorder.ts'
import { voiceFileOf } from './VoiceRecorderContext.tsx'
import { useVoicePlayer } from './VoicePlayerContext.tsx'
import { WAVEFORM_BARS } from '@jalwa/client/waveformOf'
import { formatDuration } from '@jalwa/client/fileSizes'
import { FileProblemError } from '../attachments/sendFiles.ts'
import Icon from '../components/Icon.tsx'
import type { VoiceDraft } from '../room/composerDraft.ts'
import useTheme from '../theme/useTheme.ts'

type Props = {
  userId: string
  draftKey: string
  draft: VoiceDraft
  onSend: (recording: Recording) => Promise<void>
}

/**
 * Works out a note the app never stopped, such as when the battery died: its length from its whole frames, with the
 * last frame cut short trimmed off, so it plays and sends like any note. Null when nothing was recorded.
 */
const recover = async (userId: string, fileName: string): Promise<VoiceDraft | null> => {
  const file = voiceFileOf(userId, fileName)
  if (!file.exists) return null
  const bytes = await file.bytes()
  const { durationMs, wholeBytes } = adtsLengthOf(bytes)
  if (wholeBytes === 0) {
    deleteRecording(file.uri)
    return null
  }
  if (wholeBytes < bytes.length) await file.write(bytes.subarray(0, wholeBytes))
  // shortcut: a recovered note has a flat waveform, as its peaks were in memory; decode the file if this matters
  return { fileName, durationMs, waveform: [] }
}

/**
 * A voice note waiting in the composer's draft, in place of the field: play it, delete it, or send it. One stopped by
 * leaving the app, switching accounts or reaching 30 minutes waits here, as does one the battery cut off.
 */
const VoiceDraftStrip = ({ userId, draftKey, draft, onSend }: Props) => {
  const theme = useTheme()
  const db = useClientDatabase()
  const player = useVoicePlayer()
  const [isSending, setSending] = useState(false)
  const isSendingNow = useRef(false)
  const uri = voiceFileOf(userId, draft.fileName).uri
  const noteId = `draft:${draftKey}`
  const isPlaying = player.current?.id === noteId && player.isPlaying

  // A note cut off part way has no length yet; one whose file has gone leaves the draft
  const hasLength = draft.durationMs !== null
  const { fileName } = draft
  useEffect(() => {
    if (hasLength) {
      if (!voiceFileOf(userId, fileName).exists) {
        saveDraft(db, { roomId: draftKey, voice: null }).catch(() => undefined)
      }
      return
    }
    const recoverNote = async () => {
      const recovered = await recover(userId, fileName)
      await saveDraft(db, { roomId: draftKey, voice: recovered ? JSON.stringify(recovered) : null })
    }
    recoverNote().catch((error: unknown) => {
      console.warn('[VOICE] Could not recover the voice note', error)
    })
  }, [hasLength, userId, fileName, db, draftKey])

  const clear = async () => {
    if (player.current?.id === noteId) player.close()
    deleteRecording(uri)
    await saveDraft(db, { roomId: draftKey, voice: null })
  }

  const handleDelete = () => {
    Alert.alert('Delete this voice note?', undefined, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void clear() },
    ])
  }

  const handleSend = async () => {
    if (isSendingNow.current || draft.durationMs === null) return
    isSendingNow.current = true
    setSending(true)
    try {
      await onSend({ uri, durationMs: draft.durationMs, waveform: draft.waveform ?? [] })
    } catch (error) {
      console.error('[VOICE] Could not send the voice note', error)
      Alert.alert('Couldn’t send the voice note', error instanceof FileProblemError ? error.message : 'Try again.')
      isSendingNow.current = false
      setSending(false)
      return
    }
    // Sent, as a copy that waits for its upload, so a failure here only leaves the draft to tidy. Send stays held
    // until the strip goes, so it can't send the note twice
    await clear().catch((error: unknown) => {
      console.warn('[VOICE] Could not clear the sent voice note', error)
    })
  }

  const handlePlay = () => {
    if (player.current?.id === noteId) {
      player.toggle()
      return
    }
    player.play({
      id: noteId,
      stored_file_id: '',
      name: draft.fileName,
      duration_ms: draft.durationMs,
      authorName: 'you',
      uri,
    })
  }

  const waveform = draft.waveform?.length ? draft.waveform : Array.from({ length: WAVEFORM_BARS }, () => 0)

  return (
    <>
      <View style={[styles.strip, { backgroundColor: theme.surface }]}>
        <Pressable
          testID='voice-draft-delete'
          accessibilityRole='button'
          accessibilityLabel='Delete the voice note'
          hitSlop={8}
          onPress={handleDelete}
        >
          <Icon name='trash-outline' size={22} color={theme.danger} />
        </Pressable>
        <Pressable
          testID='voice-draft-play'
          accessibilityRole='button'
          accessibilityLabel={isPlaying ? 'Pause the voice note' : 'Play the voice note'}
          disabled={!hasLength}
          hitSlop={8}
          onPress={handlePlay}
        >
          <Icon name={isPlaying ? 'pause' : 'play'} size={22} color={theme.accent} />
        </Pressable>
        <View style={styles.bars} importantForAccessibility='no-hide-descendants' accessibilityElementsHidden>
          {waveform.map((peak, index) => (
            <View
              key={index}
              style={[styles.bar, { height: 3 + (peak / 255) * 22, backgroundColor: theme.textMuted }]}
            />
          ))}
        </View>
        <Text testID='voice-draft-time' style={[styles.time, { color: theme.text }]}>
          {draft.durationMs === null ? '…' : formatDuration(draft.durationMs)}
        </Text>
      </View>
      <Pressable
        testID='voice-draft-send'
        accessibilityRole='button'
        accessibilityLabel='Send the voice note'
        disabled={isSending || !hasLength}
        style={[styles.send, { backgroundColor: theme.accent, opacity: isSending || !hasLength ? 0.5 : 1 }]}
        onPress={() => void handleSend()}
      >
        <Icon name='arrow-up' size={20} color={theme.onAccent} />
      </Pressable>
    </>
  )
}

export default VoiceDraftStrip

const styles = StyleSheet.create({
  strip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 38,
    borderRadius: 19,
    paddingHorizontal: 14,
  },
  bars: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 2, height: 28, overflow: 'hidden' },
  bar: { flex: 1, borderRadius: 2 },
  time: { fontSize: 15, fontVariant: ['tabular-nums'], minWidth: 40, textAlign: 'right' },
  send: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
})
