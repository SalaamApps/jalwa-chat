import { describe, expect, it } from 'vitest'

import pickedProblemOf from '../src/pickedProblemOf.ts'

describe('pickedProblemOf', () => {
  it('should refuse more than ten files, or one over 100 MB', () => {
    const file = { name: 'a.jpg', sizeBytes: 1000 }
    expect(pickedProblemOf([file])).toBeNull()
    expect(pickedProblemOf(Array.from({ length: 11 }, () => file))).toBe('A message can hold up to 10 photos or files.')
    expect(pickedProblemOf([{ name: 'film.mov', sizeBytes: 101 * 1024 * 1024 }])).toBe(
      'film.mov is over 100 MB, the most Jalwa sends.',
    )
    expect(pickedProblemOf([{ name: 'blank.txt', sizeBytes: 0 }])).toBe('blank.txt is empty.')
    // A size not known yet is checked again on the copy
    expect(pickedProblemOf([{ name: 'clip.mov', sizeBytes: null }])).toBeNull()
  })
})
