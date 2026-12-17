import { describe, expect, it } from 'vitest'

import calendarEventRemindersOf from '../../../../src/domains/calendarEvents/calendarEventRemindersOf.ts'

// Such as 13:05, or 12:50:30 with seconds
const at = (time: string) => new Date(`2026-12-18T${time.length === 5 ? `${time}:00` : time}Z`)
const STARTS_AT = at('14:00')
const CHANGED_AT = at('09:00')

describe('calendarEventRemindersOf', () => {
  it('should send a reminder at its time and give the next one', () => {
    const reminders = { startsAt: STARTS_AT, reminderMinutes: [60, 10, 0], changedAt: CHANGED_AT }

    expect(calendarEventRemindersOf({ ...reminders, now: at('12:00') })).toEqual({ isDue: false, nextAt: at('13:00') })
    expect(calendarEventRemindersOf({ ...reminders, now: at('13:00') })).toEqual({ isDue: true, nextAt: at('13:50') })
    expect(calendarEventRemindersOf({ ...reminders, now: at('14:00') })).toEqual({ isDue: true, nextAt: null })
  })

  it('should still send one a little late, but not once its moment has passed', () => {
    const reminders = { startsAt: STARTS_AT, reminderMinutes: [60], changedAt: CHANGED_AT }

    expect(calendarEventRemindersOf({ ...reminders, now: at('13:10') }).isDue).toBe(true)
    expect(calendarEventRemindersOf({ ...reminders, now: at('13:20') }).isDue).toBe(false)
    // A new or moved event never sends one already past, as its message just went out
    expect(calendarEventRemindersOf({ ...reminders, now: at('13:05'), changedAt: at('13:02') }).isDue).toBe(false)
  })

  it('should not send a reminder from before the event moved, when its old job runs', () => {
    // Moved at 12:50 to start at 13:50, so its hour-before reminder, at 12:50, has just passed
    const moved = { startsAt: at('13:50'), reminderMinutes: [60, 10], changedAt: at('12:50:30') }

    expect(calendarEventRemindersOf({ ...moved, now: at('13:00') })).toEqual({ isDue: false, nextAt: at('13:40') })
  })

  it('should have nothing to send for an event with no reminders', () => {
    expect(
      calendarEventRemindersOf({ startsAt: STARTS_AT, reminderMinutes: [], now: at('12:00'), changedAt: CHANGED_AT }),
    ).toEqual({
      isDue: false,
      nextAt: null,
    })
  })
})
