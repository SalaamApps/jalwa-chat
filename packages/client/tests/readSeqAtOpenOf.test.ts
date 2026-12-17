import { describe, expect, it } from 'vitest'

import readSeqAtOpenOf from '../src/readSeqAtOpenOf.ts'

describe('readSeqAtOpenOf', () => {
  it('should put the line just before a message marked unread', () => {
    expect(readSeqAtOpenOf(10, { marked_unread: 1, unread_from_seq: 4 })).toBe(3)
  })

  it('should keep the read position when it is earlier than the mark', () => {
    expect(readSeqAtOpenOf(2, { marked_unread: 1, unread_from_seq: 4 })).toBe(2)
  })

  it('should ignore a seq left from a mark that was cleared', () => {
    expect(readSeqAtOpenOf(10, { marked_unread: 0, unread_from_seq: 4 })).toBe(10)
  })

  it('should keep the read position for a room marked unread as a whole', () => {
    expect(readSeqAtOpenOf(10, { marked_unread: 1, unread_from_seq: null })).toBe(10)
    expect(readSeqAtOpenOf(10, null)).toBe(10)
  })
})
