import saveDraft from '@jalwa/client/writes/saveDraft'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import * as Haptics from 'expo-haptics'
import { File } from 'expo-file-system'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Linking } from 'react-native'
import { AudioManager } from 'react-native-audio-api'

import useVoiceRecorder, { deleteRecording, MAX_NOTE_MS, type Recording } from './useVoiceRecorder.ts'
import { useVoicePlayerActions } from './VoicePlayerContext.tsx'
import { voiceDraftDirectoryOf } from '../attachments/files.ts'
import { FileProblemError } from '../attachments/sendFiles.ts'
import { useSession } from '../auth/SessionContext.tsx'
import { type VoiceDraft, voiceDraftOf } from '../room/composerDraft.ts'

// A note shorter than this was a slip, not a message
const MIN_NOTE_MS = 700

// The composer a note records for, and its room, so the note can be found again from anywhere in the app
export type RecordingTarget = { draftKey: string; roomId: string; workspaceId: string }

type VoiceRecorderValue = {
  recorder: ReturnType<typeof useVoiceRecorder>
  target: RecordingTarget | null
  // Recording with the finger lifted, so it carries on when the person leaves the room
  isLocked: boolean
  setLocked: (isLocked: boolean) => void
  // Starts a note for a composer, asking for the microphone the first time
  begin: (target: RecordingTarget, isLocked: boolean) => Promise<void>
  // Stops and sends the note; one whose sending fails stays in the draft
  finish: (onSend: (recording: Recording) => Promise<void>) => Promise<void>
  // Stops and throws the note away
  discard: () => Promise<void>
  // Stops and keeps the note in its composer's draft, to send or delete later
  keep: () => Promise<void>
}

const VoiceRecorderContext = createContext<VoiceRecorderValue | null>(null)

/** A voice note's file in the account's voice folder, from the name its draft keeps. */
export const voiceFileOf = (userId: string, fileName: string) => new File(voiceDraftDirectoryOf(userId), fileName)

/**
 * Records voice notes for the whole app, one at a time, so a note locked to record hands free carries on while the
 * person reads another room, shown in the recording bar. The note's file is in its composer's draft from the moment
 * it starts, so a note the app never stopped, such as when the battery died, comes back in that composer to send.
 */
export const VoiceRecorderProvider = ({ children }: { children: ReactNode }) => {
  const db = useClientDatabase()
  const { session } = useSession()
  const userId = session?.userId ?? ''
  const recorder = useVoiceRecorder()
  const player = useVoicePlayerActions()
  const [target, setTarget] = useState<RecordingTarget | null>(null)
  const [isLocked, setLocked] = useState(false)
  // The note recording now, for a stop that comes from anywhere
  const recording = useRef<{ target: RecordingTarget; fileName: string } | null>(null)
  // A note being sent, kept or thrown away, which a new one waits for
  const settling = useRef(false)

  const keepInDraft = useCallback(
    async (draftKey: string, voice: VoiceDraft | null) => {
      await saveDraft(db, { roomId: draftKey, voice: voice ? JSON.stringify(voice) : null })
    },
    [db],
  )

  const begin = useCallback(
    async (next: RecordingTarget, locked: boolean) => {
      if (settling.current) return
      if (recording.current) {
        Alert.alert('You’re already recording', 'Finish the voice note you’re recording in another room first.')
        return
      }
      // A note playing would be heard in the new one
      player.close()
      // The recorder adds the extension
      const name = String(Date.now())
      const fileName = `${name}.aac`
      recording.current = { target: next, fileName }
      setTarget(next)
      try {
        const started = await recorder.start({ subDirectory: `pending-files/${userId}/voice`, fileName: name })
        if (started) {
          await keepInDraft(next.draftKey, { fileName, durationMs: null, waveform: null })
          setLocked(locked)
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
          return
        }
        recording.current = null
        setTarget(null)
        // Not started because the person let go while it was starting, or because the microphone isn't allowed
        if ((await AudioManager.checkRecordingPermissions()) === 'Granted') return
        Alert.alert('Jalwa can’t use the microphone', 'Allow it in Settings to record voice notes.', [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open Settings', onPress: () => void Linking.openSettings() },
        ])
      } catch (error) {
        recording.current = null
        setTarget(null)
        // Such as no microphone to record from, or another app holding it
        console.error('[VOICE] Could not start recording', error)
        Alert.alert('Can’t record', 'Jalwa couldn’t start the microphone. Try again in a moment.')
      }
    },
    [recorder, player, userId, keepInDraft],
  )

  /**
   * Stops the note, then sends, keeps or throws it away with `then`. Its composer goes on showing it as this one's
   * until that's done, so it never shows the file as a draft to work out while the recorder still has it.
   */
  const settle = useCallback(
    async (then: (current: NonNullable<typeof recording.current>, note: Recording | null) => Promise<void>) => {
      const current = recording.current
      if (!current) return
      recording.current = null
      settling.current = true
      setLocked(false)
      try {
        await then(current, await recorder.stop())
      } finally {
        settling.current = false
        setTarget(null)
      }
    },
    [recorder],
  )

  // Keeps a stopped note in its draft, or drops it as a slip when too short to be a message
  const keepNote = useCallback(
    async ({ target: { draftKey }, fileName }: NonNullable<typeof recording.current>, note: Recording | null) => {
      if (!note || note.durationMs < MIN_NOTE_MS) {
        if (note) deleteRecording(note.uri)
        await keepInDraft(draftKey, null)
        return
      }
      await keepInDraft(draftKey, { fileName, durationMs: note.durationMs, waveform: note.waveform })
    },
    [keepInDraft],
  )

  const finish = useCallback(
    (onSend: (note: Recording) => Promise<void>) =>
      settle(async (current, note) => {
        if (!note || note.durationMs < MIN_NOTE_MS) {
          await keepNote(current, note)
          return
        }
        try {
          await onSend(note)
          // The note was copied to wait for its upload
          deleteRecording(note.uri)
          await keepInDraft(current.target.draftKey, null)
        } catch (error) {
          console.error('[VOICE] Could not send the voice note', error)
          await keepNote(current, note)
          Alert.alert(
            'Couldn’t send the voice note',
            error instanceof FileProblemError ? error.message : 'It’s kept in the room. Try again.',
          )
        }
      }),
    [settle, keepNote, keepInDraft],
  )

  const discard = useCallback(
    () =>
      settle(async (current, note) => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
        if (note) deleteRecording(note.uri)
        await keepInDraft(current.target.draftKey, null)
      }),
    [settle, keepInDraft],
  )

  const keep = useCallback(() => settle(keepNote), [settle, keepNote])

  // A note this long stops and waits in its draft, so a forgotten locked recording doesn't run on
  const { startedAt, recordedMs, isPaused } = recorder
  useEffect(() => {
    if (startedAt === null || isPaused) return
    const timer = setTimeout(
      () => {
        void keep().catch((error: unknown) => {
          console.warn('[VOICE] Could not keep the voice note', error)
        })
      },
      Math.max(0, MAX_NOTE_MS - recordedMs - (Date.now() - startedAt)),
    )
    return () => {
      clearTimeout(timer)
    }
  }, [startedAt, recordedMs, isPaused, keep])

  // Recordings no draft points at, such as one deleted as the app closed, go at launch, so none stays on the phone
  useEffect(() => {
    if (!userId) return
    const tidy = async () => {
      const directory = voiceDraftDirectoryOf(userId)
      if (!directory.exists) return
      const drafts = await db.selectFrom('draft').select('voice').where('voice', 'is not', null).execute()
      const keptNames = new Set(drafts.map((row) => voiceDraftOf(row.voice)?.fileName))
      for (const entry of directory.list()) {
        if (entry instanceof File && !keptNames.has(entry.name) && entry.name !== recording.current?.fileName) {
          entry.delete()
        }
      }
    }
    tidy().catch((error: unknown) => {
      console.warn('[VOICE] Could not tidy the voice notes', error)
    })
  }, [db, userId])

  const value = useMemo<VoiceRecorderValue>(
    () => ({ recorder, target, isLocked, setLocked, begin, finish, discard, keep }),
    [recorder, target, isLocked, begin, finish, discard, keep],
  )

  return <VoiceRecorderContext value={value}>{children}</VoiceRecorderContext>
}

export const useVoiceRecorderContext = () => {
  const value = useContext(VoiceRecorderContext)
  if (!value) throw new Error('useVoiceRecorderContext needs a VoiceRecorderProvider')
  return value
}
