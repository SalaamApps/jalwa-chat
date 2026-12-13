import useCallAt from '@jalwa/hooks/useCallAt'
import * as Haptics from 'expo-haptics'
import { type ComponentRef, type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import {
  daysFrom,
  formatWhen,
  nextHour,
  type SuggestedTime,
  suggestedTimes,
  withClock,
  withDay,
} from '@jalwa/client/dateTime'
import Sheet from './Sheet.tsx'
import useTheme from '../theme/useTheme.ts'

const ROW_HEIGHT = 44
// A wheel tells the parent its row once it has been still this long, however the movement ended
const SETTLE_MS = 100
const WHEEL_ACTIONS = [{ name: 'increment' }, { name: 'decrement' }]
// An odd number, so one row sits in the middle
const VISIBLE_ROWS = 5
const DAYS_AHEAD = 60

const pad = (value: number) => String(value).padStart(2, '0')
const HOURS = Array.from({ length: 24 }, (_, hour) => pad(hour))
const MINUTES = Array.from({ length: 60 }, (_, minute) => pad(minute))

type WheelProps = {
  items: string[]
  index: number
  align?: 'left' | 'center'
  label: string
  onChange: (index: number) => void
}

const Wheel = ({ items, index, align = 'center', label, onChange }: WheelProps) => {
  const theme = useTheme()
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null)
  // The row in the middle while it moves, which is ahead of index until the parent hears of it
  const [centre, setCentre] = useState(index)
  const centreRef = useRef(index)
  // From a drag until something else moves the wheel: a suggestion or an accessibility action
  const isMovedByHand = useRef(false)
  // The row this wheel last told the parent, so an index it did not send is a move from outside
  const reportedRef = useRef(index)
  const settleRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (settleRef.current) clearTimeout(settleRef.current)
    },
    [],
  )

  // A suggestion, or an accessibility action, moves this one without a drag
  useEffect(() => {
    if (index === reportedRef.current) return
    reportedRef.current = index
    isMovedByHand.current = false
    // A flick still settling would report a row of this scroll's way and undo it
    if (settleRef.current) clearTimeout(settleRef.current)
    scrollRef.current?.scrollTo({ y: index * ROW_HEIGHT, animated: true })
  }, [index])

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.min(items.length - 1, Math.max(0, Math.round(event.nativeEvent.contentOffset.y / ROW_HEIGHT)))
    if (next === centreRef.current) return
    centreRef.current = next
    setCentre(next)
    if (!isMovedByHand.current) return
    void Haptics.selectionAsync()
    // Mid-fling the parent's answer would arrive a row or two late and pull the wheel back, so it hears the row once
    // the wheel is still
    if (settleRef.current) clearTimeout(settleRef.current)
    settleRef.current = setTimeout(() => {
      reportedRef.current = centreRef.current
      onChange(centreRef.current)
    }, SETTLE_MS)
  }

  return (
    // Not nestedScrollEnabled: on Android it hands a flick's leftover speed to the sheet, which closes it
    <ScrollView
      ref={scrollRef}
      style={styles.wheel}
      contentContainerStyle={styles.wheelContent}
      showsVerticalScrollIndicator={false}
      snapToInterval={ROW_HEIGHT}
      decelerationRate='fast'
      scrollEventThrottle={16}
      accessibilityRole='adjustable'
      accessibilityLabel={label}
      accessibilityValue={{ text: items[centre] }}
      accessibilityActions={WHEEL_ACTIONS}
      onAccessibilityAction={(event) => {
        const next = index + (event.nativeEvent.actionName === 'increment' ? 1 : -1)
        if (next >= 0 && next < items.length) onChange(next)
      }}
      onLayout={() => {
        scrollRef.current?.scrollTo({ y: index * ROW_HEIGHT, animated: false })
      }}
      onScroll={handleScroll}
      onScrollBeginDrag={() => {
        isMovedByHand.current = true
      }}
    >
      {items.map((item, itemIndex) => {
        const distance = Math.abs(itemIndex - centre)
        return (
          <Text
            key={item}
            style={[
              styles.wheelItem,
              { textAlign: align },
              distance === 0
                ? { color: theme.text, fontWeight: '700' }
                : { color: theme.textMuted, opacity: distance === 1 ? 0.9 : 0.4 },
            ]}
          >
            {item}
          </Text>
        )
      })}
    </ScrollView>
  )
}

// Each change takes the latest time, so two wheels settling together don't undo each other
type PickerProps = {
  value: Date
  // The chips: this evening, tomorrow and next Monday when not given
  suggestions?: (now: Date) => SuggestedTime[]
  onChange: (change: (time: Date) => Date) => void
}

const dayLabelsFrom = (now: Date, count: number) =>
  Array.from({ length: count }, (_, dayIndex) =>
    dayIndex === 0
      ? 'Today'
      : withDay(now, dayIndex, now).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }),
  )

// Day, hour and minute wheels, the same on both phones, with the chosen row on a band, always 24-hour
const Wheels = ({ value, onChange }: PickerProps) => {
  const theme = useTheme()
  // shortcut: the days are counted from when the sheet opened, so one left open past midnight is a day out; recount on a timer if that matters
  const [opened] = useState(() => new Date())
  // Far enough for a time set elsewhere further ahead, such as on the web, so the day wheel shows its true day
  const [days] = useState(() => dayLabelsFrom(opened, Math.max(DAYS_AHEAD, daysFrom(opened, value) + 1)))

  return (
    <View style={styles.wheels}>
      <View style={[styles.band, { backgroundColor: theme.surface }]} />
      <View style={styles.dayWheel}>
        <Wheel
          items={days}
          index={Math.min(days.length - 1, Math.max(0, daysFrom(opened, value)))}
          align='left'
          label='Day'
          onChange={(dayIndex) => {
            onChange((time) => withDay(time, dayIndex, opened))
          }}
        />
      </View>
      <View style={styles.clockWheel}>
        <Wheel
          items={HOURS}
          index={value.getHours()}
          label='Hour'
          onChange={(hour) => {
            onChange((time) => withClock(time, hour, time.getMinutes()))
          }}
        />
      </View>
      <Text style={[styles.colon, { color: theme.text }]}>:</Text>
      <View style={styles.clockWheel}>
        <Wheel
          items={MINUTES}
          index={value.getMinutes()}
          label='Minute'
          onChange={(minute) => {
            onChange((time) => withClock(time, time.getHours(), minute))
          }}
        />
      </View>
    </View>
  )
}

const Suggestions = ({ value, suggestions = suggestedTimes, onChange }: PickerProps) => {
  const theme = useTheme()
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {suggestions(new Date()).map((suggestion, index) => {
        // "In an hour" moves with the clock, so it is never exactly the value once picked
        const isChosen = Math.abs(suggestion.time.getTime() - value.getTime()) < 60_000
        return (
          <Pressable
            key={suggestion.label}
            testID={`when-${suggestion.label}`}
            style={[styles.chip, { backgroundColor: isChosen ? theme.accent : theme.surface }]}
            accessibilityRole='button'
            accessibilityState={{ selected: isChosen }}
            onPress={() => {
              // Worked out again at the tap, so "In an hour" means from now, however long the sheet was open
              onChange(() => suggestions(new Date())[index]?.time ?? suggestion.time)
            }}
          >
            <Text style={{ color: isChosen ? theme.onAccent : theme.text, fontWeight: '600' }}>{suggestion.label}</Text>
          </Pressable>
        )
      })}
    </ScrollView>
  )
}

/** The chips above the day, hour and minute wheels, for a form that holds its own time, such as a task's due date. */
export const DateTimePicker = ({ value, suggestions, onChange }: PickerProps) => (
  <View style={styles.picker}>
    <Suggestions value={value} suggestions={suggestions} onChange={onChange} />
    <Wheels value={value} onChange={onChange} />
  </View>
)

type ChooserProps = {
  title: string
  // The button reads "<verb> today at 17:00"
  verb: string
  // Where the wheels start; the next hour when not given
  initial?: Date
  suggestions?: PickerProps['suggestions']
  onPick: (time: Date) => void
  // Under the button, such as a link to the scheduled messages
  footer?: ReactNode
}

/**
 * Picks a time to come: chips, for this evening, tomorrow and next Monday unless given others, above day, hour and
 * minute wheels. A time
 * that has gone by greys the button out and says so, even while the sheet stays open.
 */
const DateTimeChooser = ({ title, verb, initial, suggestions, onPick, footer }: ChooserProps) => {
  const theme = useTheme()
  const [time, setTime] = useState(() => initial ?? nextHour(new Date()))
  const [now, setNow] = useState(() => new Date())
  useCallAt(
    time > now ? time : null,
    useCallback(() => {
      setNow(new Date())
    }, []),
  )
  const hasPassed = time <= now

  return (
    <View style={styles.chooser}>
      <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
      <DateTimePicker value={time} suggestions={suggestions} onChange={setTime} />
      <Pressable
        testID='when-pick'
        style={[styles.primary, { backgroundColor: hasPassed ? theme.surface : theme.accent }]}
        accessibilityRole='button'
        disabled={hasPassed}
        onPress={() => {
          // The timer can fire a moment after the time goes by
          if (time.getTime() > Date.now()) onPick(time)
        }}
      >
        <Text style={[styles.primaryText, { color: hasPassed ? theme.textMuted : theme.onAccent }]}>
          {hasPassed ? 'Pick a time still to come' : `${verb} ${formatWhen(time, new Date())}`}
        </Text>
      </Pressable>
      {footer}
    </View>
  )
}

/** The date and time sheet, for scheduling a message, a reminder, and moving either. */
const DateTimeSheet = ({ visible, onClose, ...props }: ChooserProps & { visible: boolean; onClose: () => void }) => (
  <Sheet visible={visible} onClose={onClose}>
    {/* Mounted only while open, so each opening starts from its own time */}
    {visible && <DateTimeChooser {...props} />}
  </Sheet>
)

export default DateTimeSheet

const styles = StyleSheet.create({
  chooser: { gap: 12 },
  title: { fontSize: 20, fontWeight: '600', textAlign: 'center', paddingVertical: 6 },
  picker: { gap: 8 },
  wheels: { flexDirection: 'row', alignItems: 'center', height: ROW_HEIGHT * VISIBLE_ROWS, paddingHorizontal: 8 },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: ROW_HEIGHT * Math.floor(VISIBLE_ROWS / 2),
    height: ROW_HEIGHT,
    borderRadius: 12,
  },
  dayWheel: { flex: 2, height: '100%', paddingLeft: 12 },
  clockWheel: { flex: 1, height: '100%' },
  colon: { fontSize: 20, fontWeight: '700' },
  wheel: { flex: 1 },
  wheelContent: { paddingVertical: ROW_HEIGHT * Math.floor(VISIBLE_ROWS / 2) },
  wheelItem: { height: ROW_HEIGHT, lineHeight: ROW_HEIGHT, fontSize: 20 },
  chips: { gap: 8, paddingHorizontal: 4 },
  chip: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8 },
  primary: { borderRadius: 28, alignItems: 'center', paddingVertical: 16, marginTop: 4 },
  primaryText: { fontWeight: '700', fontSize: 16 },
})
