import { describe, expect, it } from 'vitest'

import { formattedPiecesOf, stripFormatting } from '../src/formatting.ts'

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

describe('formattedPiecesOf', () => {
  it('should give each piece its formatting, inside one another too', () => {
    expect(formattedPiecesOf('*Trip* is _on_, *_~both~_* see https://x.com/_a_')).toEqual([
      { text: 'Trip', bold: true },
      { text: ' is ' },
      { text: 'on', italic: true },
      { text: ', ' },
      { text: 'both', bold: true, italic: true, strike: true },
      { text: ' see ' },
      { text: 'https://x.com/_a_', link: true },
    ])
  })

  it('should keep code as written, and leave markers not around a word alone', () => {
    expect(formattedPiecesOf('Use `*x*`\n```\nline_1\n```\nsnake_case')).toEqual([
      { text: 'Use ' },
      { text: '*x*', code: 'inline' },
      { text: '\n' },
      { text: 'line_1', code: 'block' },
      { text: '\nsnake_case' },
    ])
  })

  it('should find hashtags, inside formatting too, and leave other # alone', () => {
    expect(formattedPiecesOf('See #volcano and *#year_7*')).toEqual([
      { text: 'See ' },
      { text: '#volcano', hashtag: 'volcano' },
      { text: ' and ' },
      { text: '#year_7', bold: true, hashtag: 'year_7' },
    ])
    expect(formattedPiecesOf('Room #1, C#, x#tag, https://x.com/#tag and `#code`')).toEqual([
      { text: 'Room #1, C#, x#tag, ' },
      { text: 'https://x.com/#tag', link: true },
      { text: ' and ' },
      { text: '#code', code: 'inline' },
    ])
    expect(formattedPiecesOf('#été')).toEqual([{ text: '#été', hashtag: 'été' }])
    expect(formattedPiecesOf('#year-7- #7-b #1--a')).toEqual([
      { text: '#year-7', hashtag: 'year-7' },
      { text: '- ' },
      { text: '#7-b', hashtag: '7-b' },
      { text: ' #1--a' },
    ])
  })

  it("should show a list item's dash as a bullet, only at a line's start and outside code", () => {
    expect(formattedPiecesOf('Bring:\n- Coats\n  - *Hats*')).toEqual([
      { text: 'Bring:\n• Coats\n  • ' },
      { text: 'Hats', bold: true },
    ])
    expect(formattedPiecesOf('*Bold*- not a list')).toEqual([{ text: 'Bold', bold: true }, { text: '- not a list' }])
    expect(formattedPiecesOf('*Trip*\n- Coats')).toEqual([{ text: 'Trip', bold: true }, { text: '\n• Coats' }])
    expect(formattedPiecesOf('```\n- code\n```')).toEqual([{ text: '- code', code: 'block' }])
    expect(formattedPiecesOf('2 - 1 = 1')).toEqual([{ text: '2 - 1 = 1' }])
  })

  it('should find phone numbers, leaving dates, times, amounts and short numbers as text', () => {
    expect(formattedPiecesOf('Call +44 7700 900123 or 07700-900-456.')).toEqual([
      { text: 'Call ' },
      { text: '+44 7700 900123', phone: '+447700900123' },
      { text: ' or ' },
      { text: '07700-900-456', phone: '07700900456' },
      { text: '.' },
    ])
    expect(formattedPiecesOf('*Office (020) 7946 0958*')).toEqual([
      { text: 'Office ', bold: true },
      { text: '(020) 7946 0958', bold: true, phone: '02079460958' },
    ])
    expect(formattedPiecesOf('Call (07700 900123)')).toEqual([
      { text: 'Call (' },
      { text: '07700 900123', phone: '07700900123' },
      { text: ')' },
    ])
    for (const text of ['On 2026-12-16 at 09:30', 'Costs 1500000', 'Room 0123', 'id=0123456789', 'v1.07700900123']) {
      expect(formattedPiecesOf(text).some((piece) => piece.phone)).toBe(false)
    }
    expect(stripFormatting('Ring 07700 900123')).toBe('Ring 07700 900123')
  })

  it('should split a long message of unclosed markers quickly', () => {
    const startedAt = Date.now()
    formattedPiecesOf('*a '.repeat(3300))
    expect(Date.now() - startedAt).toBeLessThan(200)
  })
})
