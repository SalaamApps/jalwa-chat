import { describe, expect, it } from 'vitest'

import waitText from '../src/api/waitText.ts'

describe('waitText', () => {
  it('should count seconds under a minute', () => {
    expect(waitText(1)).toBe('1 second')
    expect(waitText(45)).toBe('45 seconds')
  })

  it('should round minutes up, so the wait is never shorter than said', () => {
    expect(waitText(60)).toBe('1 minute')
    expect(waitText(61)).toBe('2 minutes')
    expect(waitText(900)).toBe('15 minutes')
  })
})
