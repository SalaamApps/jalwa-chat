import { describe, expect, it } from 'vitest'

import initialsOf from '../src/components/initialsOf.ts'

describe('initialsOf', () => {
  it("should take the first letters of a name's first two words", () => {
    expect(initialsOf('Mo Rahman')).toBe('MR')
    expect(initialsOf('7B Parents and Carers')).toBe('7P')
  })

  it('should skip words that start with a symbol', () => {
    expect(initialsOf('— Staff room')).toBe('SR')
  })

  it('should keep letters outside the Latin alphabet whole', () => {
    expect(initialsOf('Ümit Şahin')).toBe('ÜŞ')
    expect(initialsOf('𝒜lice')).toBe('𝒜')
  })

  it('should give nothing for an empty name', () => {
    expect(initialsOf('')).toBe('')
  })
})
