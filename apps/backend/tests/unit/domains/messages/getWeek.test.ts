import { describe, expect, it } from 'vitest'

import getWeek from '../../../../src/domains/messages/getWeek.ts'

describe('getWeek', () => {
  it.each([
    ['2026-11-16T00:00:00Z', '2026-11-16'],
    ['2026-11-18T12:30:00Z', '2026-11-16'],
    ['2026-11-22T23:59:59Z', '2026-11-16'],
    ['2026-11-23T00:00:00Z', '2026-11-23'],
    ['2027-01-01T08:00:00Z', '2026-12-28'],
  ])('should put %s in the week starting %s', (time, week) => {
    expect(getWeek(new Date(time))).toBe(week)
  })
})
