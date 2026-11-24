import { describe, expect, it } from 'vitest'

import handleFrom from '../src/start/handleFrom.ts'

describe('handleFrom', () => {
  it('should make a handle of lowercase words joined by dashes', () => {
    expect(handleFrom('Greenfield School')).toBe('greenfield-school')
  })

  it('should drop apostrophes and accents, rather than split words on them', () => {
    expect(handleFrom("St. Mary's École")).toBe('st-marys-ecole')
  })

  it('should never start or end with a dash', () => {
    expect(handleFrom('  -- The Academy! ')).toBe('the-academy')
  })

  it('should stop at the longest handle the backend takes', () => {
    expect(handleFrom('a'.repeat(50))).toHaveLength(40)
  })
})
