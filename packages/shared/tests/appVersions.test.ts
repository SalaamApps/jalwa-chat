import { describe, expect, it } from 'vitest'

import { compareAppVersions, newestAppVersionOf } from '../src/appVersions.ts'

describe('compareAppVersions', () => {
  it('should compare each part as a number, not as text', () => {
    expect(compareAppVersions('1.10.0', '1.9.3')).toBeGreaterThan(0)
    expect(compareAppVersions('1.4.2', '1.4.10')).toBeLessThan(0)
  })

  it('should count a missing part as 0', () => {
    expect(compareAppVersions('1.4', '1.4.0')).toBe(0)
    expect(compareAppVersions('1.4', '1.4.1')).toBeLessThan(0)
  })
})

describe('newestAppVersionOf', () => {
  it('should pick the newest, or null for none', () => {
    expect(newestAppVersionOf(['1.9.0', '1.10.0', '1.2.0'])).toBe('1.10.0')
    expect(newestAppVersionOf([])).toBeNull()
  })
})
