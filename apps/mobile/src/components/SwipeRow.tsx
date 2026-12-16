import * as Haptics from 'expo-haptics'
import { type ReactNode, useCallback, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import {
  GestureDetector,
  useCompetingGestures,
  useLongPressGesture,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler'
import Animated, {
  cancelAnimation,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import SecondaryClickView from '../../modules/secondary-click/index.ts'

import Icon, { type IconName } from './Icon.tsx'
import { useSwipeList } from './SwipeListContext.tsx'
import { SETTLE_TIMING } from '../theme/motion.ts'
import useTheme from '../theme/useTheme.ts'

export type SwipeAction = {
  key: string
  label: string
  icon: IconName
  color: string
  onPress: () => void
}

type Props = {
  testID?: string
  accessibilityLabel?: string
  background: string
  // Shown when the row is swiped right, and swiped left
  leftActions?: SwipeAction[]
  rightActions?: SwipeAction[]
  onPress: () => void
  onLongPress?: () => void
  children: ReactNode
}

// The rules from docs/architecture/mobile/room-list.md: vertical movement wins, the pressed state waits, and
// tap, long-press and swipe race so only one of them happens
const SWIPE_ACTIVATE_PX = 12
const SWIPE_FAIL_VERTICAL_PX = 6
const TAP_MAX_DISTANCE_PX = 8
const LONG_PRESS_MAX_DISTANCE_PX = 10
const LONG_PRESS_MS = 400
const HIGHLIGHT_DELAY_MS = 120
const ACTION_WIDTH_PX = 76
// A flick this fast opens the row even before it reaches half the buttons' width
const OPEN_VELOCITY = 500

/**
 * A list row that opens, swipes and long-presses without clashing with the list's scroll. Swiping reveals its buttons;
 * past half their width it stays open, with one haptic tap. Put the list in a SwipeListProvider.
 */
const SwipeRow = ({
  testID,
  accessibilityLabel,
  background,
  leftActions = [],
  rightActions = [],
  onPress,
  onLongPress,
  children,
}: Props) => {
  const theme = useTheme()
  const list = useSwipeList()

  const translateX = useSharedValue(0)
  const restingX = useSharedValue(0)
  const highlight = useSharedValue(0)
  const isPastOpen = useSharedValue(false)

  const leftWidth = leftActions.length * ACTION_WIDTH_PX
  const rightWidth = rightActions.length * ACTION_WIDTH_PX

  // Whether the buttons show, so they are hidden from screen readers while the row covers them
  const [isOpen, setOpen] = useState(false)

  const close = useCallback(() => {
    restingX.value = 0
    translateX.value = withTiming(0, SETTLE_TIMING)
    setOpen(false)
  }, [restingX, translateX])

  const handleSwipeStart = useCallback(() => {
    list?.closeOtherRows(close)
    list?.setScrollLocked(true)
  }, [list, close])

  const handleSwipeEnd = useCallback(() => {
    list?.setScrollLocked(false)
  }, [list])

  const handleSettled = useCallback(
    (isNowOpen: boolean) => {
      setOpen(isNowOpen)
      if (isNowOpen) list?.setOpenRow(close)
    },
    [list, close],
  )

  const handleTap = useCallback(() => {
    // A tap that stops a fling only stops it
    if (list?.isScrolling()) return
    if (restingX.value !== 0) {
      close()
      return
    }
    list?.closeOpenRow()
    onPress()
  }, [list, onPress, close, restingX])

  const handleLongPress = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    onLongPress?.()
  }, [onLongPress])

  const handleCrossedOpen = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  }, [])

  const pan = usePanGesture({
    activeOffsetX: [-SWIPE_ACTIVATE_PX, SWIPE_ACTIVATE_PX],
    failOffsetY: [-SWIPE_FAIL_VERTICAL_PX, SWIPE_FAIL_VERTICAL_PX],
    onActivate: () => {
      'worklet'
      scheduleOnRN(handleSwipeStart)
    },
    onUpdate: (event) => {
      'worklet'
      const next = Math.min(leftWidth, Math.max(-rightWidth, restingX.value + event.translationX))
      translateX.value = next

      const isPast = next > leftWidth / 2 || next < -rightWidth / 2
      if (isPast !== isPastOpen.value) {
        isPastOpen.value = isPast
        if (isPast) scheduleOnRN(handleCrossedOpen)
      }
    },
    onDeactivate: (event) => {
      'worklet'
      // Past half the buttons' width, or flicked, it settles open, else closed
      const current = translateX.value
      let settle = 0
      if (leftWidth > 0 && current > 0 && (current > leftWidth / 2 || event.velocityX > OPEN_VELOCITY)) {
        settle = leftWidth
      }
      if (rightWidth > 0 && current < 0 && (current < -rightWidth / 2 || event.velocityX < -OPEN_VELOCITY)) {
        settle = -rightWidth
      }
      isPastOpen.value = false
      restingX.value = settle
      translateX.value = withTiming(settle, SETTLE_TIMING)
      scheduleOnRN(handleSettled, settle !== 0)
    },
    onFinalize: () => {
      'worklet'
      scheduleOnRN(handleSwipeEnd)
    },
  })

  const longPress = useLongPressGesture({
    enabled: Boolean(onLongPress),
    minDuration: LONG_PRESS_MS,
    maxDistance: LONG_PRESS_MAX_DISTANCE_PX,
    onActivate: () => {
      'worklet'
      scheduleOnRN(handleLongPress)
    },
  })

  const tap = useTapGesture({
    maxDistance: TAP_MAX_DISTANCE_PX,
    onBegin: () => {
      'worklet'
      highlight.value = withDelay(HIGHLIGHT_DELAY_MS, withTiming(1, { duration: 60 }))
    },
    onActivate: () => {
      'worklet'
      highlight.value = withSequence(withTiming(1, { duration: 40 }), withTiming(0, { duration: 220 }))
      scheduleOnRN(handleTap)
    },
    onFinalize: (event) => {
      'worklet'
      if (!event.canceled) return
      cancelAnimation(highlight)
      highlight.value = withTiming(0, { duration: 120 })
    },
  })

  const gesture = useCompetingGestures(pan, longPress, tap)

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
    backgroundColor: interpolateColor(highlight.value, [0, 1], [background, theme.pressed]),
  }))
  const leftStyle = useAnimatedStyle(() => ({ opacity: translateX.value > 0 ? 1 : 0 }))
  const rightStyle = useAnimatedStyle(() => ({ opacity: translateX.value < 0 ? 1 : 0 }))

  const renderButtons = (actions: SwipeAction[], side: 'left' | 'right') =>
    actions.length > 0 && (
      <Animated.View
        // The row offers these as accessibility actions, so the buttons under a closed row stay out of the way
        accessibilityElementsHidden={!isOpen}
        importantForAccessibility={isOpen ? 'auto' : 'no-hide-descendants'}
        style={[
          styles.buttons,
          side === 'left' ? styles.buttonsLeft : styles.buttonsRight,
          side === 'left' ? leftStyle : rightStyle,
        ]}
      >
        {actions.map((action) => (
          <Pressable
            key={action.key}
            testID={testID && `${testID}-${action.key}`}
            style={[styles.button, { backgroundColor: action.color }]}
            accessibilityRole='button'
            onPress={() => {
              close()
              action.onPress()
            }}
          >
            <Icon name={action.icon} size={22} color='#ffffff' />
            <Text style={styles.actionLabel}>{action.label}</Text>
          </Pressable>
        ))}
      </Animated.View>
    )

  return (
    <View style={styles.container}>
      {renderButtons(leftActions, 'left')}
      {renderButtons(rightActions, 'right')}
      <GestureDetector gesture={gesture}>
        <Animated.View
          testID={testID}
          // Screen readers can't swipe a row open, so its actions are offered as actions on the row itself
          accessible
          accessibilityRole='button'
          accessibilityLabel={accessibilityLabel}
          accessibilityActions={[
            ...[...leftActions, ...rightActions].map((action) => ({ name: action.key, label: action.label })),
            ...(onLongPress ? [{ name: 'longpress', label: 'More' }] : []),
          ]}
          onAccessibilityAction={({ nativeEvent }) => {
            if (nativeEvent.actionName === 'activate') onPress()
            else if (nativeEvent.actionName === 'longpress') onLongPress?.()
            else [...leftActions, ...rightActions].find((action) => action.key === nativeEvent.actionName)?.onPress()
          }}
          style={rowStyle}
        >
          {/* Inside the row, so it slides with it and never covers the swipe buttons */}
          {onLongPress ? <SecondaryClickView onSecondaryClick={onLongPress}>{children}</SecondaryClickView> : children}
        </Animated.View>
      </GestureDetector>
    </View>
  )
}

export default SwipeRow

const styles = StyleSheet.create({
  container: { overflow: 'hidden' },
  buttons: { position: 'absolute', top: 0, bottom: 0, flexDirection: 'row' },
  buttonsLeft: { left: 0 },
  buttonsRight: { right: 0 },
  button: { width: ACTION_WIDTH_PX, alignItems: 'center', justifyContent: 'center', gap: 4 },
  actionLabel: { color: '#ffffff', fontSize: 12, fontWeight: '600' },
})
