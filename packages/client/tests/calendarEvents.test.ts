import { describe, expect, it } from 'vitest'

import { calendarEventOf, eventProblemOf, eventWhenOf, icsOf, remindersWordsOf } from '../src/calendarEvents.ts'
import selectRoomCalendarEvents from '../src/queries/selectRoomCalendarEvents.ts'
import toUploadData from '../src/toUploadData.ts'
import postMessage from '../src/writes/postMessage.ts'
import updateCalendarEvent from '../src/writes/updateCalendarEvent.ts'
import createTestDatabase from './createTestDatabase.ts'

const NOW = new Date(2026, 11, 17, 9, 0)
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute)

const EVENT = {
  id: 'event-1',
  messageId: 'message-1',
  authorUserId: 'tara',
  title: 'Parents’ evening, Year 7; bring forms',
  location: 'Main hall',
  startsAt: new Date('2026-12-18T17:00:00Z'),
  endsAt: null,
  reminderMinutes: [1440, 60],
  remindsEveryone: true,
  isCancelled: false,
}

describe('calendar events on the device', () => {
  it('should write an event with its message, read it back, and change only what is given', async () => {
    const { db } = createTestDatabase()
    const messageId = await postMessage(db, {
      roomId: 'science',
      workspaceId: 'north',
      userId: 'tara',
      content: '',
      event: {
        title: 'Trip meeting',
        location: null,
        startsAt: '2026-12-18T17:00:00.000Z',
        endsAt: null,
        reminderMinutes: [60, 1440],
        remindsEveryone: false,
      },
    })

    const [row] = await selectRoomCalendarEvents(db, { roomId: 'science' }).execute()
    expect(row && calendarEventOf(row)).toMatchObject({
      messageId,
      authorUserId: 'tara',
      title: 'Trip meeting',
      // The furthest ahead first, as calendar apps list them
      reminderMinutes: [1440, 60],
      remindsEveryone: false,
      isCancelled: false,
    })
    expect(row && toUploadData('calendar_event', row)).toMatchObject({
      reminder_minutes: [60, 1440],
      reminds_everyone: false,
    })

    await updateCalendarEvent(db, row?.id ?? '', { location: 'Library', isCancelled: true })
    const [changed] = await selectRoomCalendarEvents(db, { roomId: 'science' }).execute()
    expect(changed && calendarEventOf(changed)).toMatchObject({
      title: 'Trip meeting',
      location: 'Library',
      isCancelled: true,
    })
  })
})

describe('eventWhenOf', () => {
  it('should give the day and times, both days when it ends on another, and the year when it is not this one', () => {
    expect(eventWhenOf({ startsAt: at(18, 14), endsAt: null }, NOW)).toBe('Fri 18 Dec, 14:00')
    expect(eventWhenOf({ startsAt: at(18, 14), endsAt: at(18, 15, 30) }, NOW)).toBe('Fri 18 Dec, 14:00 to 15:30')
    expect(eventWhenOf({ startsAt: at(18, 14), endsAt: at(19, 9) }, NOW)).toBe('Fri 18 Dec, 14:00 to Sat 19 Dec, 09:00')
    expect(eventWhenOf({ startsAt: new Date(2027, 0, 4, 9), endsAt: null }, NOW)).toBe('Mon 4 Jan 2027, 09:00')
  })
})

describe('remindersWordsOf', () => {
  it('should list the reminders in words, and leave out any this app does not know', () => {
    expect(remindersWordsOf([1440, 60, 0])).toBe('1 day before, 1 hour before and When it starts')
    expect(remindersWordsOf([7])).toBeNull()
    expect(remindersWordsOf([])).toBeNull()
  })
})

describe('eventProblemOf', () => {
  it('should ask for a title, a start still to come, and an end after the start', () => {
    expect(eventProblemOf({ title: ' ', startsAt: at(18, 14), endsAt: null }, NOW)).toBe('Give the event a title.')
    expect(eventProblemOf({ title: 'Trip', startsAt: at(16, 14), endsAt: null }, NOW)).toBe(
      'Choose a start time still to come.',
    )
    expect(eventProblemOf({ title: 'Trip', startsAt: at(18, 14), endsAt: at(18, 13) }, NOW)).toBe(
      'It can’t end before it starts.',
    )
    expect(eventProblemOf({ title: 'Trip', startsAt: at(18, 14), endsAt: null }, NOW)).toBeNull()
  })
})

describe('icsOf', () => {
  it('should make a calendar file with escaped text, an hour long when it has no end, and an alarm per reminder', () => {
    const ics = icsOf(EVENT, { roomName: 'Year 7', now: new Date('2026-12-17T09:00:00Z') })
    // A folded line goes on after a line break and a space
    const lines = ics.replace(/\r\n /g, '').split('\r\n')

    expect(lines).toContain('DTSTART:20261218T170000Z')
    expect(lines).toContain('DTEND:20261218T180000Z')
    expect(lines).toContain(String.raw`SUMMARY:Parents’ evening\, Year 7\; bring forms`)
    expect(lines).toContain('LOCATION:Main hall')
    expect(lines.filter((line) => line.startsWith('TRIGGER:'))).toEqual(['TRIGGER:-PT1440M', 'TRIGGER:-PT60M'])
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
  })

  it('should fold a long line at 75 bytes, never inside a character', () => {
    const title = `${'x'.repeat(70)}🎉 اجتماع أولياء الأمور ${'y'.repeat(100)}`
    const ics = icsOf({ ...EVENT, title }, { roomName: 'Year 7', now: NOW })
    const lines = ics.split('\r\n')

    expect(lines.every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true)
    expect(lines.some((line) => line.includes('🎉'))).toBe(true)
    expect(ics.replace(/\r\n /g, '')).toContain(`SUMMARY:${title}`)
  })
})
