import { describe, expect, it } from 'vitest'

import { daysFrom, formatWhen, withDay } from '../src/components/dateTime.ts'

// Days around a clock change are 23 or 25 hours long, which 24-hour steps get wrong
process.env.TZ = 'Europe/London'

describe('dateTime across a clock change', () => {
  it('should count calendar days when the clocks go forward and back', () => {
    // The clocks go forward on 29 March 2026 and back on 25 October 2026
    const beforeSpring = new Date(2026, 2, 28, 23, 30)
    expect(daysFrom(beforeSpring, new Date(2026, 2, 29, 0, 30))).toBe(1)
    expect(withDay(new Date(2026, 2, 28, 9, 0), 1, beforeSpring)).toEqual(new Date(2026, 2, 29, 9, 0))
    const beforeAutumn = new Date(2026, 9, 24, 23, 30)
    expect(formatWhen(new Date(2026, 9, 25, 23, 0), beforeAutumn)).toBe('tomorrow at 23:00')
  })
})
