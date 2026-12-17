import { EVENT_REMINDER_WORDS, isEventReminderMinutes } from '@jalwa/shared/calendarEvents'

import daysFrom from './daysFrom.ts'
import { formatClock } from './dateTime.ts'
import parseJsonColumn from './parseJsonColumn.ts'
import type { CalendarEventRow } from './queries/selectRoomCalendarEvents.ts'

export type CalendarEvent = {
  id: string
  messageId: string
  authorUserId: string
  title: string
  location: string | null
  startsAt: Date
  endsAt: Date | null
  // Minutes before it starts, soonest to the start last
  reminderMinutes: number[]
  remindsEveryone: boolean
  isCancelled: boolean
}

// An event as the apps show it, from its synced row
export const calendarEventOf = (row: CalendarEventRow): CalendarEvent => ({
  id: row.id,
  messageId: row.message_id,
  authorUserId: row.author_user_id,
  title: row.title,
  location: row.location ?? null,
  startsAt: new Date(row.starts_at),
  endsAt: row.ends_at ? new Date(row.ends_at) : null,
  reminderMinutes: parseJsonColumn<number[]>(row.reminder_minutes ?? null, []).sort((a, b) => b - a),
  remindsEveryone: Boolean(row.reminds_everyone),
  isCancelled: Boolean(row.cancelled_at),
})

// Such as "Fri 18 Dec", put together, as the year would otherwise bring a comma after the day's name
const dayOf = (time: Date, now: Date) => {
  const weekday = time.toLocaleDateString('en-GB', { weekday: 'short' })
  const date = time.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(time.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  })
  return `${weekday} ${date}`
}

/**
 * When an event is, in the device's time zone: "Thu 18 Dec, 14:00 to 15:00", or with both days when it ends on
 * another. The year shows when it isn't this one.
 */
export const eventWhenOf = ({ startsAt, endsAt }: Pick<CalendarEvent, 'startsAt' | 'endsAt'>, now: Date) => {
  const start = `${dayOf(startsAt, now)}, ${formatClock(startsAt)}`
  if (!endsAt) return start
  if (daysFrom(startsAt, endsAt) === 0) return `${start} to ${formatClock(endsAt)}`
  return `${start} to ${dayOf(endsAt, now)}, ${formatClock(endsAt)}`
}

// Such as "1 day before and 1 hour before", or null for none
export const remindersWordsOf = (reminderMinutes: number[]) => {
  const words = reminderMinutes.flatMap((minutes) =>
    isEventReminderMinutes(minutes) ? [EVENT_REMINDER_WORDS[minutes]] : [],
  )
  if (words.length === 0) return null
  return words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`
}

type EventDraft = { title: string; startsAt: Date; endsAt: Date | null }

// What stops an event being sent, as a sentence, or null when it can go. Both apps ask before sending
export const eventProblemOf = ({ title, startsAt, endsAt }: EventDraft, now: Date) => {
  if (!title.trim()) return 'Give the event a title.'
  if (startsAt <= now) return 'Choose a start time still to come.'
  if (endsAt && endsAt < startsAt) return 'It can’t end before it starts.'
  return null
}

const ICS_LINE_BYTES_MAX = 75

// Text as a calendar file needs it: backslashes, commas, semicolons and line breaks escaped
const icsText = (text: string) => text.replace(/[\\,;]/g, (character) => `\\${character}`).replace(/\r?\n/g, '\\n')

const icsTime = (time: Date) => `${time.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`

// Bytes a character takes in UTF-8
const utf8BytesOf = (character: string) => {
  const codePoint = character.codePointAt(0) ?? 0
  if (codePoint < 0x80) return 1
  if (codePoint < 0x800) return 2
  return codePoint < 0x10000 ? 3 : 4
}

// A long line goes on in lines that start with a space, as calendar files must be at most 75 bytes a line. It folds
// between characters, never inside one, so emoji and Arabic stay whole
const foldLine = (line: string) => {
  const parts: string[] = []
  let part = ''
  let bytes = 0
  for (const character of line) {
    const size = utf8BytesOf(character)
    // The lines after the first start with a space, which counts
    if (bytes + size > ICS_LINE_BYTES_MAX - (parts.length > 0 ? 1 : 0)) {
      parts.push(part)
      part = ''
      bytes = 0
    }
    part += character
    bytes += size
  }
  return [...parts, part].join('\r\n ')
}

/**
 * The event as a calendar file (.ics), with its reminders as alarms, for adding it to a calendar app. One with no end
 * lasts an hour there.
 */
export const icsOf = (event: CalendarEvent, { roomName, now }: { roomName: string; now: Date }) => {
  const endsAt = event.endsAt ?? new Date(event.startsAt.getTime() + 60 * 60 * 1000)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Jalwa//Events//EN',
    'BEGIN:VEVENT',
    `UID:${event.id}@jalwachat.com`,
    `DTSTAMP:${icsTime(now)}`,
    `DTSTART:${icsTime(event.startsAt)}`,
    `DTEND:${icsTime(endsAt)}`,
    `SUMMARY:${icsText(event.title)}`,
    ...(event.location ? [`LOCATION:${icsText(event.location)}`] : []),
    `DESCRIPTION:${icsText(`From ${roomName} in Jalwa`)}`,
    ...event.reminderMinutes.flatMap((minutes) => [
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${icsText(event.title)}`,
      `TRIGGER:-PT${minutes}M`,
      'END:VALARM',
    ]),
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `${lines.map(foldLine).join('\r\n')}\r\n`
}

// The chips for an event's end: half an hour, an hour or two hours after it starts
export const endTimesAfter = (startsAt: Date) =>
  [
    { label: '30 minutes later', minutes: 30 },
    { label: '1 hour later', minutes: 60 },
    { label: '2 hours later', minutes: 120 },
  ].map(({ label, minutes }) => ({ label, time: new Date(startsAt.getTime() + minutes * 60 * 1000) }))
