import { describe, expect, it } from 'vitest'

import durationOf from '../src/durationOf.ts'

describe('durationOf', () => {
  it('should say hours when they are not whole days', () => {
    expect(durationOf(1)).toBe('1 hour')
    expect(durationOf(12)).toBe('12 hours')
    expect(durationOf(36)).toBe('36 hours')
  })

  it('should say days, one without an s, when they are whole', () => {
    expect(durationOf(24)).toBe('1 day')
    expect(durationOf(168)).toBe('7 days')
  })
})
