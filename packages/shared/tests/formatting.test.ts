import { describe, expect, it } from 'vitest'

import { stripFormatting } from '../src/formatting.ts'

describe('stripFormatting', () => {
  it('should take out bold, italic, strike, code and quote markers', () => {
    expect(stripFormatting('*Trip* is _on_, ~not~ off. Use `form-7`\n> Bring lunch\n```\nline 1\n```')).toBe(
      'Trip is on, not off. Use form-7\nBring lunch\nline 1',
    )
  })

  it('should leave links and code as written, and take out markers inside one another', () => {
    expect(stripFormatting('See https://x.com/a/_b_/c and `*x*`, *_both_*\n```\n_keep_\n```')).toBe(
      'See https://x.com/a/_b_/c and *x*, both\n_keep_',
    )
  })

  it('should strip a long message of unclosed markers quickly', () => {
    const startedAt = Date.now()
    stripFormatting('*a '.repeat(3300))
    expect(Date.now() - startedAt).toBeLessThan(200)
    expect(() => stripFormatting(`${'*'.repeat(5000)}x${'*'.repeat(5000)}`)).not.toThrow()
    // All three kinds inside one another are taken out
    expect(stripFormatting('*_~a~_*')).toBe('a')
  })

  it('should leave markers that are not around a word alone', () => {
    expect(stripFormatting('snake_case_name, 2*3*4, a * b * c, * not bold*, mail_me@example.com')).toBe(
      'snake_case_name, 2*3*4, a * b * c, * not bold*, mail_me@example.com',
    )
  })
})
