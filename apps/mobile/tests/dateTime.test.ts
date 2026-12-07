import { describe, expect, it } from 'vitest'

import { formatWhen, nextHour, reminderTimes, suggestedTimes, withClock, withDay } from '../src/components/dateTime.ts'

// A Wednesday afternoon
const NOW = new Date(2026, 10, 25, 14, 20)

describe('dateTime', () => {
  it('should start at the next hour, on the hour', () => {
    expect(nextHour(NOW)).toEqual(new Date(2026, 10, 25, 15, 0))
  })

  it('should move a time to another day or clock time', () => {
    expect(withDay(new Date(2026, 10, 25, 9, 30), 3, NOW)).toEqual(new Date(2026, 10, 28, 9, 30))
    expect(withClock(NOW, 8, 5)).toEqual(new Date(2026, 10, 25, 8, 5))
  })

  it('should suggest this evening only while it is still to come, and next Monday never today', () => {
    expect(suggestedTimes(NOW).map((suggestion) => suggestion.time)).toEqual([
      new Date(2026, 10, 25, 15, 20),
      new Date(2026, 10, 25, 18, 0),
      new Date(2026, 10, 26, 9, 0),
      new Date(2026, 10, 30, 9, 0),
    ])
    const mondayEvening = new Date(2026, 10, 30, 19, 0)
    expect(suggestedTimes(mondayEvening).map((suggestion) => suggestion.label)).toEqual([
      'In an hour',
      'Tomorrow, 09:00',
      'Next Monday, 09:00',
    ])
    expect(suggestedTimes(mondayEvening).at(-1)?.time).toEqual(new Date(2026, 11, 7, 9, 0))
  })

  it('should suggest a reminder soon, or tomorrow as quiet hours end', () => {
    expect(reminderTimes(NOW, { start: '22:00', end: '07:00' })).toEqual([
      { label: 'In 5 minutes', time: new Date(2026, 10, 25, 14, 25) },
      { label: 'In 30 minutes', time: new Date(2026, 10, 25, 14, 50) },
      { label: 'In an hour', time: new Date(2026, 10, 25, 15, 20) },
      { label: 'Tomorrow, 07:00', time: new Date(2026, 10, 26, 7, 0) },
    ])
  })

  it('should remind tomorrow at 09:00 for someone without quiet hours', () => {
    for (const quietHours of [
      { start: null, end: null },
      { start: '08:00', end: '08:00' },
    ]) {
      expect(reminderTimes(NOW, quietHours).at(-1)).toEqual({
        label: 'Tomorrow, 09:00',
        time: new Date(2026, 10, 26, 9, 0),
      })
    }
  })

  it('should say when in words', () => {
    expect(formatWhen(new Date(2026, 10, 25, 17, 0), NOW)).toBe('today at 17:00')
    expect(formatWhen(new Date(2026, 10, 26, 9, 0), NOW)).toBe('tomorrow at 09:00')
    expect(formatWhen(new Date(2026, 10, 27, 9, 0), NOW)).toBe('on Friday 27 November at 09:00')
  })
})
