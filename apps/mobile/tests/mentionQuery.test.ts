import { describe, expect, it } from 'vitest'

import { insertMention, mentionQueryOf } from '../src/room/mentionQuery.ts'

describe('mentionQueryOf', () => {
  it('should find the name typed after an @ before the cursor', () => {
    expect(mentionQueryOf('Hi @sa', 6)).toBe('sa')
    expect(mentionQueryOf('@', 1)).toBe('')
    expect(mentionQueryOf('Hi @sa there', 12)).toBe(null)
    expect(mentionQueryOf('mail me@school.org', 18)).toBe(null)
  })
})

describe('insertMention', () => {
  it('should replace what was typed with the full name and move the cursor past it', () => {
    expect(insertMention('Hi @sa, bring it', 6, 'Sam Patel')).toEqual({ text: 'Hi @Sam Patel , bring it', cursor: 14 })
    expect(insertMention('@', 1, 'all')).toEqual({ text: '@all ', cursor: 5 })
  })
})
