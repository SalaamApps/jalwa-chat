import { describe, expect, it } from 'vitest'

import waveformOf from '../src/waveformOf.ts'

describe('waveformOf', () => {
  it('should group peaks into bars, each its loudest, with the loudest at 255', () => {
    expect(waveformOf([0.1, 0.2, 0.4, 0.1, 0.05, 0.2], 3)).toEqual([128, 255, 128])
    expect(waveformOf([0.5, 0.25], 64)).toEqual([255, 128])
    expect(waveformOf([0, 0], 2)).toEqual([0, 0])
    expect(waveformOf([])).toEqual([])
  })

  it('should never make more bars than it is given', () => {
    expect(waveformOf(Array.from({ length: 1000 }, (_, index) => index / 1000))).toHaveLength(64)
  })
})
