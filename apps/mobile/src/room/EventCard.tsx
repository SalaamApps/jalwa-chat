import { type CalendarEvent, eventWhenOf, remindersWordsOf } from '@jalwa/client/calendarEvents'
import updateCalendarEvent from '@jalwa/client/writes/updateCalendarEvent'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { createEventInCalendarAsync } from 'expo-calendar/legacy'
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native'

import Icon from '../components/Icon.tsx'

type Props = {
  event: CalendarEvent
  roomName: string
  // Its author, who may change it, cancel it or put it back on
  isAuthor: boolean
  textColor: string
  mutedColor: string
  accent: string
  onChange: () => void
}

const logFailure = (what: string) => (error: unknown) => {
  console.error(`[EVENT] Could not ${what}`, error)
}

/**
 * An event in its message: what, when, where and its reminders, with Add to calendar, which opens the phone's own
 * new-event screen filled in. Its author can change it, cancel it, or put it back on.
 */
const EventCard = ({ event, roomName, isAuthor, textColor, mutedColor, accent, onChange }: Props) => {
  const db = useClientDatabase()
  const reminders = remindersWordsOf(event.reminderMinutes)

  // The calendar keeps the event's own reminders, which the phone then gives without Jalwa
  const handleAddToCalendar = () => {
    createEventInCalendarAsync({
      title: event.title,
      startDate: event.startsAt,
      endDate: event.endsAt ?? new Date(event.startsAt.getTime() + 60 * 60 * 1000), // An hour when it has no end
      location: event.location ?? undefined,
      notes: `From ${roomName} on Jalwa`,
      alarms: event.reminderMinutes.map((minutes) => ({ relativeOffset: -minutes })),
    }).catch(logFailure('add it to the calendar'))
  }

  const handleCancel = () => {
    Alert.alert('Cancel the event?', 'It stays in the room marked cancelled, and sends no more reminders.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel it',
        style: 'destructive',
        onPress: () => {
          updateCalendarEvent(db, event.id, { isCancelled: true }).catch(logFailure('cancel it'))
        },
      },
    ])
  }

  const actions = [
    ...(event.isCancelled ? [] : [{ key: 'calendar', label: 'Add to calendar', run: handleAddToCalendar }]),
    ...(isAuthor && !event.isCancelled
      ? [
          { key: 'change', label: 'Change', run: onChange },
          { key: 'cancel', label: 'Cancel event', run: handleCancel },
        ]
      : []),
    ...(isAuthor && event.isCancelled
      ? [
          {
            key: 'restore',
            label: 'Put it back on',
            run: () => {
              updateCalendarEvent(db, event.id, { isCancelled: false }).catch(logFailure('put it back on'))
            },
          },
        ]
      : []),
  ]

  return (
    <View testID={`event-${event.id}`} style={styles.card}>
      <View style={styles.line}>
        <Icon name='calendar-outline' size={16} color={accent} />
        <Text style={[styles.kind, { color: accent }]}>{event.isCancelled ? 'Event, cancelled' : 'Event'}</Text>
      </View>
      <Text style={[styles.title, { color: textColor }, event.isCancelled && styles.struck]}>{event.title}</Text>
      <Text style={{ color: textColor }}>{eventWhenOf(event, new Date())}</Text>
      {event.location && (
        <View style={styles.detail}>
          <Icon name='location-outline' size={14} color={mutedColor} />
          <Text style={[styles.detailText, { color: textColor }]}>{event.location}</Text>
        </View>
      )}
      {reminders && !event.isCancelled && (
        <View style={styles.detail}>
          <Icon name='notifications-outline' size={14} color={mutedColor} />
          <Text style={[styles.detailText, { color: mutedColor, fontSize: 13 }]}>
            {event.remindsEveryone ? 'Reminds everyone' : 'Reminds'} {reminders.toLowerCase()}
          </Text>
        </View>
      )}
      <View style={styles.buttons}>
        {actions.map((action) => (
          <Pressable
            key={action.key}
            testID={`event-${action.key}`}
            style={[styles.button, { borderColor: accent }]}
            accessibilityRole='button'
            onPress={action.run}
          >
            <Text style={[styles.buttonText, { color: textColor }]}>{action.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

export default EventCard

const styles = StyleSheet.create({
  card: { gap: 4, marginTop: 6, minWidth: 220 },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  // An icon beside text that may wrap, which stays beside its first line
  detail: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  detailText: { flexShrink: 1 },
  kind: { fontWeight: '700' },
  title: { fontSize: 16, fontWeight: '600' },
  struck: { textDecorationLine: 'line-through' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  button: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 },
  buttonText: { fontSize: 13, fontWeight: '600' },
})
