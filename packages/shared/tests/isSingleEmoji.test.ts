import { describe, expect, it } from 'vitest'

import isSingleEmoji from '../src/isSingleEmoji.ts'

describe('isSingleEmoji', () => {
  it.each(['👍', '❤️', '🇬🇧', '👍🏽', '👨‍👩‍👧', '1️⃣', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', '🧑🏽‍💻'])('should accept %s', (emoji) => {
    expect(isSingleEmoji(emoji)).toBe(true)
  })

  it.each(['', 'a', '👍👍', 'ok', '👍 ', '<script>', '😀\u0301', '🇬', '😀\u200D'])('should refuse %j', (text) => {
    expect(isSingleEmoji(text)).toBe(false)
  })
})
