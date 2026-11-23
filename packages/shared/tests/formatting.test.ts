import { describe, expect, it } from 'vitest'

import { stripFormatting } from '../src/formatting.ts'

describe('stripFormatting', () => {
  it('should take out bold, italic, strike, code and quote markers', () => {
    expect(stripFormatting('*Trip* is _on_, ~not~ off. Use `form-7`\n> Bring lunch\n```\nline 1\n```')).toBe(
      'Trip is on, not off. Use form-7\nBring lunch\nline 1',
    )
  })

  it('should leave markers that are not around a word alone', () => {
    expect(stripFormatting('snake_case_name, 2*3*4, a * b * c, * not bold*, mail_me@example.com')).toBe(
      'snake_case_name, 2*3*4, a * b * c, * not bold*, mail_me@example.com',
    )
  })
})
