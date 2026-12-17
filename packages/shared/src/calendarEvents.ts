// How long before an event starts each reminder can go out, in minutes, as calendar apps offer. Stored on synced rows,
// so this only grows
export const EVENT_REMINDER_MINUTES = [0, 10, 30, 60, 120, 24 * 60, 2 * 24 * 60, 7 * 24 * 60] as const

export type EventReminderMinutes = (typeof EVENT_REMINDER_MINUTES)[number]

// What both apps call each reminder
export const EVENT_REMINDER_WORDS: Record<EventReminderMinutes, string> = {
  0: 'When it starts',
  10: '10 minutes before',
  30: '30 minutes before',
  60: '1 hour before',
  120: '2 hours before',
  [24 * 60]: '1 day before',
  [2 * 24 * 60]: '2 days before',
  [7 * 24 * 60]: '1 week before',
}

// The reminders a new event starts with
export const DEFAULT_EVENT_REMINDERS: EventReminderMinutes[] = [24 * 60, 60]

export const isEventReminderMinutes = (minutes: number): minutes is EventReminderMinutes =>
  EVENT_REMINDER_MINUTES.some((choice) => choice === minutes)
