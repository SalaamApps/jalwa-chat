import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { useAnimatedStyle } from 'react-native-reanimated'

import { useVoicePlayer } from './VoicePlayerContext.tsx'
import { formatDuration } from '../attachments/pickedFiles.ts'
import Icon from '../components/Icon.tsx'
import useTheme from '../theme/useTheme.ts'

/**
 * The voice note playing, under the header of every tab and room, so it can be paused, sped up or stopped after
 * scrolling away from it or leaving its room. Nothing shows while no note is playing.
 */
const MiniPlayer = () => {
  const theme = useTheme()
  const player = useVoicePlayer()
  const { current, progress } = player
  const barStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }))
  if (!current) return null

  return (
    <View style={[styles.bar, { backgroundColor: theme.surface, borderBottomColor: theme.line }]}>
      <Pressable
        testID='mini-player-toggle'
        accessibilityRole='button'
        accessibilityLabel={player.isPlaying ? 'Pause the voice note' : 'Play the voice note'}
        hitSlop={8}
        onPress={player.toggle}
      >
        <Icon name={player.isPlaying ? 'pause' : 'play'} size={22} color={theme.accent} />
      </Pressable>
      <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
        Voice note from {current.authorName}
      </Text>
      <Text style={[styles.time, { color: theme.textMuted }]}>
        {formatDuration(player.positionSeconds * 1000)} / {formatDuration(current.duration_ms ?? 0)}
      </Text>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={`Speed ${player.rate} times`}
        hitSlop={8}
        onPress={player.nextRate}
      >
        <Text style={[styles.rate, { color: theme.text }]}>{player.rate}×</Text>
      </Pressable>
      <Pressable
        testID='mini-player-close'
        accessibilityRole='button'
        accessibilityLabel='Stop the voice note'
        hitSlop={8}
        onPress={player.close}
      >
        <Icon name='close' size={20} color={theme.textMuted} />
      </Pressable>
      <Animated.View style={[styles.progress, { backgroundColor: theme.accent }, barStyle]} />
    </View>
  )
}

export default MiniPlayer

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { flex: 1, fontSize: 14, fontWeight: '600' },
  time: { fontSize: 12, fontVariant: ['tabular-nums'] },
  rate: { fontSize: 13, fontWeight: '700' },
  progress: { position: 'absolute', left: 0, bottom: 0, height: 2 },
})
