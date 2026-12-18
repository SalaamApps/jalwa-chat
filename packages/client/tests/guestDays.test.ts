import { describe, expect, it } from 'vitest'

import { guestDaysWordsOf, guestEndOf } from '../src/guestDays.ts'

describe('guestEndOf', () => {
  it('should end on the last minute of the day that many days on, across a month', () => {
    const end = guestEndOf(3, new Date(2026, 0, 30, 14, 5))

    expect([end.getFullYear(), end.getMonth(), end.getDate(), end.getHours(), end.getMinutes()]).toEqual([
      2026, 1, 2, 23, 59,
    ])
  })

  it('should say one day without a plural', () => {
    expect(guestDaysWordsOf(1)).toBe('1 day')
    expect(guestDaysWordsOf(7)).toBe('7 days')
  })
})
