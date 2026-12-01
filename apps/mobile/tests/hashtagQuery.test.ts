import { describe, expect, it } from 'vitest'

import { hashtagQueryOf, insertHashtag } from '../src/room/hashtagQuery.ts'

describe('hashtagQueryOf', () => {
  it('should find the tag typed after a # before the cursor', () => {
    expect(hashtagQueryOf('See #volc', 9)).toBe('volc')
    expect(hashtagQueryOf('#', 1)).toBe('')
    expect(hashtagQueryOf('#year-7', 7)).toBe('year-7')
    expect(hashtagQueryOf('See #volc there', 15)).toBe(null)
    expect(hashtagQueryOf('I like C#', 9)).toBe(null)
  })
})

describe('insertHashtag', () => {
  it('should replace the tag around the cursor with the whole one, a space after only where needed, and move past it', () => {
    expect(insertHashtag('#', 1, 'Volcano')).toEqual({ text: '#Volcano ', cursor: 9 })
    expect(insertHashtag('See #volc, ok', 9, 'volcano')).toEqual({ text: 'See #volcano, ok', cursor: 12 })
    expect(insertHashtag('See #vo trip', 7, 'volcano')).toEqual({ text: 'See #volcano trip', cursor: 12 })
    expect(insertHashtag('See #vo-trip ok', 7, 'volcano')).toEqual({ text: 'See #volcano ok', cursor: 12 })
  })
})
