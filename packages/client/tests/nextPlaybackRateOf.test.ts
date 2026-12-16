import { describe, expect, it } from 'vitest'

import nextPlaybackRateOf from '../src/nextPlaybackRateOf.ts'

describe('nextPlaybackRateOf', () => {
  it('should step through each speed and back to 1×', () => {
    expect(nextPlaybackRateOf(1)).toBe(1.5)
    expect(nextPlaybackRateOf(1.5)).toBe(2)
    expect(nextPlaybackRateOf(2)).toBe(1)
  })
})
