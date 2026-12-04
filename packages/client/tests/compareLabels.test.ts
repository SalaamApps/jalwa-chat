import { describe, expect, it } from 'vitest'

import compareLabels from '../src/compareLabels.ts'

describe('compareLabels', () => {
  it('should sort by position, then by name with numbers in order', () => {
    const labels = [
      { name: 'Under 10s', position: 0 },
      { name: 'Seniors', position: 1 },
      { name: 'Under 9s', position: 0 },
      { name: 'Coaches', position: null },
    ]

    expect(labels.sort(compareLabels).map((label) => label.name)).toEqual([
      'Coaches',
      'Under 9s',
      'Under 10s',
      'Seniors',
    ])
  })
})
