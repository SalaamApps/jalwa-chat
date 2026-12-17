import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import type { AttachmentRow } from '@jalwa/client/queries/selectRoomAttachments'
import { useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { useAnimatedStyle } from 'react-native-reanimated'

import { useVoicePlayer } from './VoicePlayerContext.tsx'
import { WAVEFORM_BARS } from '@jalwa/client/waveformOf'
import { formatDuration } from '@jalwa/client/fileSizes'
import Icon from '../components/Icon.tsx'

type Props = {
  attachment: AttachmentRow
  textColor: string
  mutedColor: string
  accent: string
  // Starts this note, and the room's later ones after it
  // A note replying to the person that they haven't played, marked with a dot until they do
  isUnheard?: boolean
  onPlay: () => void
}

const BAR_GAP = 1.5
const MAX_BAR_HEIGHT = 28

/** A voice note's bars across the width given, from its saved peaks; a note without them shows a flat line. */
const Bars = ({ waveform, color, width }: { waveform: number[]; color: string; width: number }) => (
  // Not a touch target itself, so a tap's position is measured across the whole waveform
  <View style={[styles.bars, { width }]} pointerEvents='none'>
    {(waveform.length > 0 ? waveform : Array.from({ length: WAVEFORM_BARS }, () => 0)).map((peak, index) => (
      <View
        key={index}
        style={{
          flex: 1,
          height: Math.max(3, (peak / 255) * MAX_BAR_HEIGHT),
          borderRadius: 2,
          backgroundColor: color,
        }}
      />
    ))}
  </View>
)

/**
 * A voice note in its message: play and pause, its waveform filling as it plays, tap the waveform to go to that point,
 * and the speed, 1×, 1.5× or 2×, while it's the one playing. It sits inside the message's one element for screen
 * readers, which play it from the message's actions.
 */
const VoiceNoteView = ({ attachment, textColor, mutedColor, accent, isUnheard = false, onPlay }: Props) => {
  const player = useVoicePlayer()
  const [width, setWidth] = useState(0)
  const waveform = parseJsonColumn<number[]>(attachment.waveform, [])
  const isCurrent = player.current?.id === attachment.id
  const isPlaying = isCurrent && player.isPlaying
  const duration = attachment.duration_ms ?? 0
  const { progress } = player
  const playedStyle = useAnimatedStyle(() => ({ width: isCurrent ? progress.value * width : 0 }))

  return (
    <View style={styles.note}>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
        hitSlop={8}
        onPress={() => {
          if (isCurrent) player.toggle()
          else onPlay()
        }}
      >
        {isCurrent && player.isLoading ? (
          <ActivityIndicator color={accent} />
        ) : (
          <Icon name={isPlaying ? 'pause' : 'play'} size={26} color={accent} />
        )}
      </Pressable>
      <View style={styles.middle}>
        <Pressable
          style={styles.waveform}
          onLayout={(event) => {
            setWidth(event.nativeEvent.layout.width)
          }}
          // Tapping the bars goes to that point in the note playing, or plays one that isn't
          onPress={({ nativeEvent }) => {
            if (!isCurrent) onPlay()
            else if (width > 0) player.seek(nativeEvent.locationX / width)
          }}
        >
          <Bars waveform={waveform} color={mutedColor} width={width} />
          <Animated.View style={[styles.played, playedStyle]} pointerEvents='none'>
            <Bars waveform={waveform} color={accent} width={width} />
          </Animated.View>
        </Pressable>
        <View style={styles.footer}>
          <Text style={[styles.time, { color: mutedColor }]}>
            {formatDuration(isCurrent && player.positionSeconds > 0 ? player.positionSeconds * 1000 : duration)}
          </Text>
          {isUnheard && !isCurrent && (
            <View testID='voice-unheard' style={[styles.unheard, { backgroundColor: accent }]} />
          )}
        </View>
      </View>
      {isCurrent && (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={`Speed ${player.rate} times`}
          style={[styles.rate, { backgroundColor: `${mutedColor}33` }]}
          onPress={player.nextRate}
        >
          <Text style={[styles.rateText, { color: textColor }]}>{player.rate}×</Text>
        </Pressable>
      )}
    </View>
  )
}

export default VoiceNoteView

const styles = StyleSheet.create({
  note: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 220 },
  middle: { flex: 1, gap: 2 },
  waveform: { height: MAX_BAR_HEIGHT },
  bars: { flexDirection: 'row', alignItems: 'center', gap: BAR_GAP, height: MAX_BAR_HEIGHT },
  played: { position: 'absolute', left: 0, top: 0, bottom: 0, overflow: 'hidden' },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  time: { fontSize: 12 },
  unheard: { width: 7, height: 7, borderRadius: 4 },
  rate: { borderRadius: 10, paddingHorizontal: 7, paddingVertical: 3 },
  rateText: { fontSize: 12, fontWeight: '700' },
})
