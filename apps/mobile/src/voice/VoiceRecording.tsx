import * as Haptics from 'expo-haptics'
import { useCallback, useEffect, useState } from 'react'
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import { AudioManager } from 'react-native-audio-api'
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler'
import Animated, {
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import useVoiceRecorder, { deleteRecording, LIVE_BARS, MAX_NOTE_MS, type Recording } from './useVoiceRecorder.ts'
import { useVoicePlayerActions } from './VoicePlayerContext.tsx'
import { formatDuration } from '../attachments/pickedFiles.ts'
import { FileProblemError } from '../attachments/sendFiles.ts'
import Icon from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'

// Sliding this far left throws the note away, and this far up keeps it recording with the finger lifted
const CANCEL_PX = 110
const LOCK_PX = 80
// A note shorter than this was a slip, not a message
const MIN_NOTE_MS = 700
// Holding this long starts recording; a tap only says how, as a stray tap is the commonest slip on a microphone
const HOLD_MS = 180
const HINT_MS = 2000

/**
 * A voice note being recorded from the composer: hold the microphone to record, let go to send; slide left to cancel
 * or up to lock, after which Delete, Pause and Send show. Sending writes the note like any file (onSend).
 */
export const useVoiceRecording = (onSend: (recording: Recording) => Promise<void>) => {
  const recorder = useVoiceRecorder()
  const player = useVoicePlayerActions()
  const [isLocked, setLocked] = useState(false)
  // How far the finger has slid, for the cancel and lock hints
  const slideX = useSharedValue(0)
  const slideY = useSharedValue(0)

  const begin = useCallback(
    async (locked: boolean) => {
      // A note playing would be heard in the new one
      player.close()
      try {
        if (await recorder.start()) {
          setLocked(locked)
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
          return
        }
        // Not started because the person let go while it was starting, or because the microphone isn't allowed
        if ((await AudioManager.checkRecordingPermissions()) === 'Granted') return
        Alert.alert('Jalwa can’t use the microphone', 'Allow it in Settings to record voice notes.', [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open Settings', onPress: () => void Linking.openSettings() },
        ])
      } catch (error) {
        // Such as no microphone to record from, or another app holding it
        console.error('[VOICE] Could not start recording', error)
        Alert.alert('Can’t record', 'Jalwa couldn’t start the microphone. Try again in a moment.')
      }
    },
    [recorder, player],
  )

  const finish = useCallback(async () => {
    setLocked(false)
    slideX.value = withTiming(0)
    slideY.value = withTiming(0)
    let recording: Recording | null = null
    try {
      recording = await recorder.stop()
      if (!recording || recording.durationMs < MIN_NOTE_MS) return
      await onSend(recording)
    } catch (error) {
      console.error('[VOICE] Could not send the voice note', error)
      Alert.alert('Couldn’t send the voice note', error instanceof FileProblemError ? error.message : 'Try again.')
    } finally {
      // The note was copied to wait for its upload, so the recorder's file goes either way
      if (recording) deleteRecording(recording.uri)
    }
  }, [recorder, onSend, slideX, slideY])

  const discard = useCallback(async () => {
    setLocked(false)
    slideX.value = withTiming(0)
    slideY.value = withTiming(0)
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
    try {
      await recorder.cancel()
    } catch (error) {
      console.warn('[VOICE] Could not throw the voice note away', error)
    }
  }, [recorder, slideX, slideY])

  // A note this long sends itself, so a forgotten locked recording doesn't run on
  const { startedAt, recordedMs, isPaused } = recorder
  useEffect(() => {
    if (startedAt === null || isPaused) return
    const timer = setTimeout(() => void finish(), Math.max(0, MAX_NOTE_MS - recordedMs - (Date.now() - startedAt)))
    return () => {
      clearTimeout(timer)
    }
  }, [startedAt, recordedMs, isPaused, finish])

  return { recorder, isLocked, setLocked, begin, finish, discard, slideX, slideY }
}

export type VoiceRecording = ReturnType<typeof useVoiceRecording>

const LiveBar = ({ recent, index, color }: { recent: SharedValue<number[]>; index: number; color: string }) => {
  // Drawn on the UI thread from the peaks the audio worklet writes, so the JS thread never sees them
  const style = useAnimatedStyle(() => {
    const peak = recent.value[index] ?? 0
    return { height: 3 + Math.min(1, Math.sqrt(peak) * 1.3) * 25 }
  })
  return <Animated.View style={[styles.liveBar, { backgroundColor: color }, style]} />
}

/** What takes the field's place while recording: the time, the live bars, and the way to cancel, or the controls. */
export const RecordingStrip = ({ voice }: { voice: VoiceRecording }) => {
  const theme = useTheme()
  const { recorder } = voice
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (recorder.isPaused) return
    // From now, as the clock stood still while paused and the time since resuming starts after it
    setNow(Date.now())
    const timer = setInterval(() => {
      setNow(Date.now())
    }, 250)
    return () => {
      clearInterval(timer)
    }
  }, [recorder.isPaused])
  const elapsed = Math.max(
    0,
    recorder.recordedMs + (recorder.isPaused || recorder.startedAt === null ? 0 : now - recorder.startedAt),
  )
  const hintStyle = useAnimatedStyle(() => ({
    opacity: interpolate(voice.slideX.value, [-CANCEL_PX, 0], [0, 1], 'clamp'),
    transform: [{ translateX: voice.slideX.value / 2 }],
  }))

  return (
    <View style={[styles.strip, { backgroundColor: theme.surface }]}>
      {voice.isLocked ? (
        <Pressable
          testID='voice-delete'
          accessibilityRole='button'
          accessibilityLabel='Delete the voice note'
          hitSlop={8}
          onPress={() => void voice.discard()}
        >
          <Icon name='trash-outline' size={22} color={theme.danger} />
        </Pressable>
      ) : (
        <View style={[styles.dot, { backgroundColor: theme.danger }]} />
      )}
      <Text style={[styles.time, { color: theme.text }]} accessibilityLabel={`Recording, ${formatDuration(elapsed)}`}>
        {formatDuration(elapsed)}
      </Text>
      {voice.isLocked ? (
        <>
          <View style={styles.bars} importantForAccessibility='no-hide-descendants' accessibilityElementsHidden>
            {Array.from({ length: LIVE_BARS }, (_, index) => (
              <LiveBar key={index} recent={recorder.recent} index={index} color={theme.accent} />
            ))}
          </View>
          <Pressable
            testID='voice-pause'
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
            <Icon name={recorder.isPaused ? 'mic' : 'pause'} size={22} color={theme.danger} />
          </Pressable>
        </>
      ) : (
        <Animated.Text style={[styles.hint, { color: theme.textMuted }, hintStyle]}>‹ Slide to cancel</Animated.Text>
      )}
    </View>
  )
}

/**
 * The microphone in Send's place while the field is empty. Hold to record and let go to send; slide left to cancel or
 * up to lock. A tap says how; a screen reader's double tap records hands free. Once locked, it sends.
 */
export const MicButton = ({ voice }: { voice: VoiceRecording }) => {
  const theme = useTheme()
  const isRecording = voice.recorder.isRecording
  const { slideX, slideY } = voice

  const handleHold = useCallback(() => {
    void voice.begin(false)
  }, [voice])
  const handleLetGo = useCallback(() => {
    if (!voice.isLocked) void voice.finish()
  }, [voice])
  const handleCancel = useCallback(() => {
    void voice.discard()
  }, [voice])
  const [isHintShown, setHintShown] = useState(false)
  const handleTap = useCallback(() => {
    setHintShown(true)
  }, [])
  useEffect(() => {
    if (!isHintShown) return
    const timer = setTimeout(() => {
      setHintShown(false)
    }, HINT_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [isHintShown])
  const handleLock = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    voice.setLocked(true)
  }, [voice])

  // shortcut: hold-to-record is one pan that activates after a short hold, so it can't clash with the room's swipes
  const pan = usePanGesture({
    activateAfterLongPress: HOLD_MS,
    enabled: !voice.isLocked,
    onActivate: () => {
      'worklet'
      scheduleOnRN(handleHold)
    },
    onUpdate: (event) => {
      'worklet'
      slideX.value = Math.min(0, event.translationX)
      slideY.value = Math.min(0, event.translationY)
    },
    onDeactivate: (event) => {
      'worklet'
      // A touch the system took, such as for a call or a notification, throws the note away rather than sending half
      if (event.canceled || event.translationX < -CANCEL_PX) scheduleOnRN(handleCancel)
      else if (event.translationY < -LOCK_PX) scheduleOnRN(handleLock)
      else scheduleOnRN(handleLetGo)
      slideX.value = withTiming(0)
      slideY.value = withTiming(0)
    },
  })
  const tap = useTapGesture({
    enabled: !voice.isLocked,
    onActivate: () => {
      'worklet'
      scheduleOnRN(handleTap)
    },
  })
  // A tap and a hold race, so letting go of a hold never also counts as a tap
  const gesture = useCompetingGestures(pan, tap)
  const buttonStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: slideX.value },
      { translateY: slideY.value },
      { scale: isRecording && !voice.isLocked ? 1.35 : 1 },
    ],
  }))
  const lockStyle = useAnimatedStyle(() => ({
    opacity: isRecording && !voice.isLocked ? 1 : 0,
    transform: [{ translateY: interpolate(slideY.value, [-LOCK_PX, 0], [-20, 0], 'clamp') }],
  }))

  if (voice.isLocked) {
    return (
      <Pressable
        testID='voice-send'
        accessibilityRole='button'
        accessibilityLabel='Send the voice note'
        style={[styles.button, { backgroundColor: theme.accent }]}
        onPress={() => void voice.finish()}
      >
        <Icon name='arrow-up' size={20} color={theme.onAccent} />
      </Pressable>
    )
  }

  return (
    <View>
      {isHintShown && (
        <View style={[styles.tip, { backgroundColor: theme.text }]} pointerEvents='none'>
          <Text style={{ color: theme.background, fontSize: 13 }}>Hold to record, let go to send</Text>
        </View>
      )}
      <Animated.View style={[styles.lock, { backgroundColor: theme.surface }, lockStyle]} pointerEvents='none'>
        <Icon name='lock-closed' size={16} color={theme.textMuted} />
      </Animated.View>
      <GestureDetector gesture={gesture}>
        <Animated.View
          testID='composer-mic'
          accessible
          accessibilityRole='button'
          accessibilityLabel='Record a voice note'
          accessibilityHint='Hold to record and let go to send, or double tap to record hands free'
          onAccessibilityAction={({ nativeEvent }) => {
            // Screen readers can't hold, so a double tap records hands free
            if (nativeEvent.actionName === 'activate') void voice.begin(true)
          }}
          accessibilityActions={[{ name: 'activate' }]}
          style={[styles.button, { backgroundColor: isRecording ? theme.danger : theme.surface }, buttonStyle]}
        >
          <Icon name='mic' size={20} color={isRecording ? '#ffffff' : theme.accent} />
        </Animated.View>
      </GestureDetector>
    </View>
  )
}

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
  dot: { width: 10, height: 10, borderRadius: 5 },
  time: { fontSize: 15, fontVariant: ['tabular-nums'], minWidth: 40 },
  bars: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 2, height: 28, overflow: 'hidden' },
  liveBar: { flex: 1, borderRadius: 2 },
  hint: { flex: 1, textAlign: 'center', fontSize: 15 },
  button: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  tip: { position: 'absolute', bottom: 46, right: 0, width: 220, borderRadius: 8, padding: 8, alignItems: 'center' },
  lock: {
    position: 'absolute',
    bottom: 48,
    left: 7,
    width: 24,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
