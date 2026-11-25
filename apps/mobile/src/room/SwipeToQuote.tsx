import * as Haptics from 'expo-haptics'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import Icon from '../components/Icon.tsx'
import { SETTLE_TIMING } from '../theme/motion.ts'
import useTheme from '../theme/useTheme.ts'

type Props = {
  enabled: boolean
  onQuote: () => void
  children: ReactNode
}

// The rules from docs/architecture/mobile/room-list.md: it starts only after moving right, never left or up and down,
// and the left edge stays free for going back
const START_PX = 15
const FAIL_LEFT_PX = 10
const FAIL_VERTICAL_PX = 10
const EDGE_PX = 24
const QUOTE_AT_PX = 60
const MAX_PX = 90
const FAR = 10_000

/** A message that quotes itself in the composer when swiped right past a point, with one haptic tap there. */
const SwipeToQuote = ({ enabled, onQuote, children }: Props) => {
  const theme = useTheme()
  const offset = useSharedValue(0)
  const isPast = useSharedValue(false)

  const handleCrossed = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  }

  const pan = usePanGesture({
    enabled,
    activeOffsetX: [-FAR, START_PX],
    failOffsetX: [-FAIL_LEFT_PX, FAR],
    failOffsetY: [-FAIL_VERTICAL_PX, FAIL_VERTICAL_PX],
    hitSlop: { left: -EDGE_PX },
    onUpdate: (event) => {
      'worklet'
      offset.value = Math.min(MAX_PX, Math.max(0, event.translationX))
      const past = offset.value >= QUOTE_AT_PX
      if (past !== isPast.value) {
        isPast.value = past
        if (past) scheduleOnRN(handleCrossed)
      }
    },
    onDeactivate: () => {
      'worklet'
      if (isPast.value) scheduleOnRN(onQuote)
      isPast.value = false
      offset.value = withTiming(0, SETTLE_TIMING)
    },
  })

  const rowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }] }))
  const iconStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, offset.value / QUOTE_AT_PX) }))

  return (
    <View>
      <Animated.View style={[styles.icon, iconStyle]}>
        <Icon name='arrow-undo' size={20} color={theme.accent} />
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={rowStyle}>{children}</Animated.View>
      </GestureDetector>
    </View>
  )
}

export default SwipeToQuote

const styles = StyleSheet.create({
  icon: { position: 'absolute', left: 16, top: 0, bottom: 0, justifyContent: 'center' },
})
