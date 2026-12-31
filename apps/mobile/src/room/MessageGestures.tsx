import * as Haptics from 'expo-haptics'
import { type ComponentRef, type ReactNode, useRef } from 'react'
import { StyleSheet, View } from 'react-native'
import {
  GestureDetector,
  useCompetingGestures,
  useLongPressGesture,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import SecondaryClickView from '../../modules/secondary-click/index.ts'
import Icon from '../components/Icon.tsx'
import { SETTLE_TIMING } from '../theme/motion.ts'
import useTheme from '../theme/useTheme.ts'

export type BubbleRect = { x: number; y: number; width: number; height: number }

type Props = {
  // Swiping right quotes the message; off where the person may not post or it was deleted
  canQuote: boolean
  onQuote: () => void
  // Swiping left opens Message info, on the person's own messages, or anyone's for those who may see it
  onInfo?: () => void
  // Holding, or a right-click with a mouse, opens the focus view over where the message is on screen
  onLongPress: (rect: BubbleRect) => void
  onDoubleTap?: () => void
  children: ReactNode
}

// The rules from docs/architecture/mobile/room-list.md: a swipe starts only after moving sideways, never up and down,
// a long-press fails once the finger moves, and the left edge stays free for going back
const START_PX = 15
const FAIL_VERTICAL_PX = 10
const EDGE_PX = 24
const COMMIT_PX = 60
const MAX_PX = 90
const LONG_PRESS_MS = 400
const LONG_PRESS_MAX_DISTANCE_PX = 10

/**
 * A message's gestures, racing so only one happens: swipe right to quote, swipe left for Message info,
 * hold or right-click for the focus view, double-tap to react. One haptic tap marks the point where letting go of a
 * swipe acts.
 */
const MessageGestures = ({ canQuote, onQuote, onInfo, onLongPress, onDoubleTap, children }: Props) => {
  const theme = useTheme()
  const viewRef = useRef<ComponentRef<typeof View>>(null)
  const offset = useSharedValue(0)
  const isPast = useSharedValue(false)
  const canInfo = Boolean(onInfo)

  const handleCrossed = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  }

  const handleCommit = (side: number) => {
    if (side > 0) onQuote()
    else onInfo?.()
  }

  const openFocus = () => {
    viewRef.current?.measureInWindow((x, y, width, height) => {
      onLongPress({ x, y, width, height })
    })
  }

  const handleLongPress = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    openFocus()
  }

  const pan = usePanGesture({
    enabled: canQuote || canInfo,
    activeOffsetX: [canInfo ? -START_PX : -10_000, canQuote ? START_PX : 10_000],
    failOffsetY: [-FAIL_VERTICAL_PX, FAIL_VERTICAL_PX],
    hitSlop: { left: -EDGE_PX },
    onUpdate: (event) => {
      'worklet'
      const least = canInfo ? -MAX_PX : 0
      const most = canQuote ? MAX_PX : 0
      offset.value = Math.min(most, Math.max(least, event.translationX))
      const past = Math.abs(offset.value) >= COMMIT_PX
      if (past !== isPast.value) {
        isPast.value = past
        if (past) scheduleOnRN(handleCrossed)
      }
    },
    onDeactivate: () => {
      'worklet'
      if (isPast.value) scheduleOnRN(handleCommit, offset.value)
      isPast.value = false
      offset.value = withTiming(0, SETTLE_TIMING)
    },
  })

  const longPress = useLongPressGesture({
    minDuration: LONG_PRESS_MS,
    maxDistance: LONG_PRESS_MAX_DISTANCE_PX,
    onActivate: () => {
      'worklet'
      scheduleOnRN(handleLongPress)
    },
  })

  const doubleTap = useTapGesture({
    enabled: Boolean(onDoubleTap),
    numberOfTaps: 2,
    onActivate: () => {
      'worklet'
      if (onDoubleTap) scheduleOnRN(onDoubleTap)
    },
  })

  const gesture = useCompetingGestures(pan, longPress, doubleTap)

  const rowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }] }))
  const quoteIconStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, offset.value) / COMMIT_PX) }))
  const infoIconStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, -offset.value) / COMMIT_PX) }))

  return (
    <View ref={viewRef} collapsable={false}>
      <Animated.View style={[styles.icon, styles.left, quoteIconStyle]}>
        <Icon name='arrow-undo' size={20} color={theme.accent} />
      </Animated.View>
      <Animated.View style={[styles.icon, styles.right, infoIconStyle]}>
        <Icon name='information-circle-outline' size={20} color={theme.accent} />
      </Animated.View>
      <GestureDetector gesture={gesture}>
        <Animated.View style={rowStyle}>
          <SecondaryClickView onSecondaryClick={openFocus}>{children}</SecondaryClickView>
        </Animated.View>
      </GestureDetector>
    </View>
  )
}

export default MessageGestures

const styles = StyleSheet.create({
  icon: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center' },
  left: { left: 16 },
  right: { right: 16 },
})
