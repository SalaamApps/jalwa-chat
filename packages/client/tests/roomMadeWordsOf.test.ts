import { describe, expect, it } from 'vitest'

import roomMadeWordsOf from '../src/roomMadeWordsOf.ts'

describe('roomMadeWordsOf', () => {
  it('should say the day and who made it', () => {
    expect(roomMadeWordsOf('2026-03-03 10:00:00Z', 'Adam Adeyemi')).toBe('Made on 3 March 2026 by Adam Adeyemi')
  })

  it('should leave out a maker the device does not know', () => {
    expect(roomMadeWordsOf('2026-03-03 10:00:00Z', null)).toBe('Made on 3 March 2026')
  })

  it('should say nothing before the date has synced', () => {
    expect(roomMadeWordsOf(null, 'Adam Adeyemi')).toBeNull()
  })
})
