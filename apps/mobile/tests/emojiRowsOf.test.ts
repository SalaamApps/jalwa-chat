import { describe, expect, it } from 'vitest'

import emojiRowsOf from '../src/components/emojiRowsOf.ts'

const GROUPS = [
  {
    name: 'Smileys',
    emojis: [
      { emoji: '😀', name: 'grinning face', emoji_version: '1.0' },
      { emoji: '😂', name: 'face with tears of joy', emoji_version: '0.6' },
      { emoji: '🫨', name: 'shaking face', emoji_version: '15.0' },
      { emoji: '🙂‍↔️', name: 'head shaking horizontally', emoji_version: '15.1' },
    ],
  },
  { name: 'Animals', emojis: [{ emoji: '🐶', name: 'dog face', emoji_version: '1.0' }] },
]

describe('emojiRowsOf', () => {
  it('should put each group under its heading, in rows, leaving out emoji too new for older phones', () => {
    expect(emojiRowsOf(GROUPS, '', 2)).toEqual([
      { key: 'title-Smileys', title: 'Smileys', emojis: [] },
      { key: 'Smileys-0', title: null, emojis: ['😀', '😂'] },
      { key: 'Smileys-2', title: null, emojis: ['🫨'] },
      { key: 'title-Animals', title: 'Animals', emojis: [] },
      { key: 'Animals-0', title: null, emojis: ['🐶'] },
    ])
  })

  it('should find emoji whose names have every word searched', () => {
    expect(emojiRowsOf(GROUPS, ' Face jo', 8)).toEqual([{ key: 'found-0', title: null, emojis: ['😂'] }])
  })
})
