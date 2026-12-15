import { Pressable, StyleSheet, Text, View } from 'react-native'

import { useRecordedMs } from './VoiceRecording.tsx'
import { useVoiceRecorderContext } from './VoiceRecorderContext.tsx'
import { formatDuration } from '../attachments/pickedFiles.ts'
import Icon from '../components/Icon.tsx'
import { useOpenRoom, useSelectedRoomId } from '../shell/SplitView.tsx'
import useTheme from '../theme/useTheme.ts'

type Props = {
  // The room open beneath, whose composer shows its own note, so the bar stays away there; on a wide screen, the one
  // open beside the list
  exceptRoomId?: string
}

/**
 * A voice note recording in another room, under the header of every tab and room, after leaving the room with the note
 * locked: pause or carry on, or stop to keep it in that room's composer. Tapping it goes back to the room.
 */
const RecordingBar = ({ exceptRoomId }: Props) => {
  const theme = useTheme()
  const { recorder, target, keep } = useVoiceRecorderContext()
  const openRoom = useOpenRoom()
  const recordedMs = useRecordedMs(recorder)
  const selectedRoomId = useSelectedRoomId()
  if (!target || !recorder.isRecording || target.roomId === (exceptRoomId ?? selectedRoomId)) return null

  return (
    <Pressable
      testID='recording-bar'
      accessibilityRole='button'
      accessibilityLabel={`${recorder.isPaused ? 'Paused' : 'Recording'} a voice note, ${formatDuration(recordedMs)}`}
      accessibilityHint='Goes back to its room'
      style={[styles.bar, { backgroundColor: theme.surface, borderBottomColor: theme.line }]}
      onPress={() => {
        openRoom(target.roomId, { workspaceId: target.workspaceId })
      }}
    >
      <View style={[styles.dot, { backgroundColor: recorder.isPaused ? theme.textMuted : theme.danger }]} />
      <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
        {recorder.isPaused ? 'Voice note paused' : 'Recording a voice note'}
      </Text>
      <Text style={[styles.time, { color: theme.textMuted }]}>{formatDuration(recordedMs)}</Text>
      <Pressable
        testID='recording-bar-pause'
        accessibilityRole='button'
        accessibilityLabel={recorder.isPaused ? 'Carry on recording' : 'Pause'}
        hitSlop={8}
        onPress={() => {
          const change = recorder.isPaused ? recorder.resume() : recorder.pause()
          change.catch((error: unknown) => {
            console.warn('[VOICE] Could not pause or carry on', error)
          })
        }}
      >
        <Icon name={recorder.isPaused ? 'mic' : 'pause'} size={20} color={theme.danger} />
      </Pressable>
      <Pressable
        testID='recording-bar-stop'
        accessibilityRole='button'
        accessibilityLabel='Stop, and keep the voice note in its room'
        hitSlop={8}
        onPress={() => {
          keep().catch((error: unknown) => {
            console.warn('[VOICE] Could not keep the voice note', error)
          })
        }}
      >
        <Icon name='stop' size={20} color={theme.text} />
      </Pressable>
    </Pressable>
  )
}

export default RecordingBar

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  title: { flex: 1, fontSize: 14, fontWeight: '600' },
  time: { fontSize: 12, fontVariant: ['tabular-nums'] },
})
