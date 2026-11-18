import { describe, expect, it } from 'vitest'

import isInQuietHours from '../../../../src/domains/push/isInQuietHours.ts'

const at = (iso: string) => new Date(iso)

describe('isInQuietHours', () => {
  it('should wrap hours that cross midnight, in the given time zone', () => {
    const hours = { start: '22:00', end: '07:00', timeZone: 'Europe/London' }

    // 23:30 and 06:59 in London in summer, which is UTC+1
    expect(isInQuietHours(hours, at('2026-07-01T22:30:00Z'))).toBe(true)
    expect(isInQuietHours(hours, at('2026-07-02T05:59:00Z'))).toBe(true)
    expect(isInQuietHours(hours, at('2026-07-02T06:00:00Z'))).toBe(false)
    expect(isInQuietHours(hours, at('2026-07-01T20:59:00Z'))).toBe(false)
  })

  it('should keep hours within a day, and treat the same start and end as none', () => {
    expect(isInQuietHours({ start: '12:00', end: '13:00', timeZone: 'UTC' }, at('2026-07-01T12:30:00Z'))).toBe(true)
    expect(isInQuietHours({ start: '12:00', end: '13:00', timeZone: 'UTC' }, at('2026-07-01T13:00:00Z'))).toBe(false)
    expect(isInQuietHours({ start: '09:00', end: '09:00', timeZone: 'UTC' }, at('2026-07-01T09:00:00Z'))).toBe(false)
  })
})
