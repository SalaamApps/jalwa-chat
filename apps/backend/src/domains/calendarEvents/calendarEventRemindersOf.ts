// A reminder this late, after a restart or a slow queue, still goes. One later than this is dropped, as the moment
// has passed
const REMINDER_LATE_MS = 15 * 60 * 1000 // 15 mins
// A reminder due this soon goes now, rather than waiting for the next run
const REMINDER_EARLY_MS = 60 * 1000 // 1 min

type Reminders = {
  startsAt: Date
  reminderMinutes: number[]
  now: Date
  // When the event was made or last changed: a reminder whose time came before that is never sent, as the message just
  // told everyone, and a moved event's old reminders no longer apply
  changedAt: Date
}

/**
 * Whether an event has a reminder due now, and when its next one after that is due, or null when none is left. Two
 * reminders due together send one push.
 *
 * @example
 * // An event at 14:00 with reminders an hour and ten minutes before, checked at 13:00
 * calendarEventRemindersOf({ startsAt: 14:00, reminderMinutes: [60, 10], now: 13:00, changedAt: 9:00 }) // { isDue: true, nextAt: 13:50 }
 */
const calendarEventRemindersOf = ({ startsAt, reminderMinutes, now, changedAt }: Reminders) => {
  const times = reminderMinutes.map((minutes) => startsAt.getTime() - minutes * 60 * 1000)
  const since = Math.max(now.getTime() - REMINDER_LATE_MS, changedAt.getTime())
  const isDue = times.some((time) => time > since && time <= now.getTime() + REMINDER_EARLY_MS)
  const later = times.filter((time) => time > now.getTime() + REMINDER_EARLY_MS)
  return { isDue, nextAt: later.length > 0 ? new Date(Math.min(...later)) : null }
}

export default calendarEventRemindersOf
