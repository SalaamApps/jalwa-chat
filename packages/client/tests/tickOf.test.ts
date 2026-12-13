import { describe, expect, it } from 'vitest'

import tickOf, { readSeqsOf } from '../src/tickOf.ts'

const receipts = [
  { user_id: 'me', read_seq: 9 },
  { user_id: 'ali', read_seq: 9 },
  { user_id: 'sam', read_seq: 4 },
  { user_id: 'new', read_seq: null },
]

describe('readSeqsOf', () => {
  it('should list how far everyone else has read, lowest first, with nothing read as 0', () => {
    expect(readSeqsOf(receipts, 'me')).toEqual([0, 4, 9])
  })
})

describe('tickOf', () => {
  const readSeqs = readSeqsOf(receipts, 'me')

  it('should go from a clock to one tick, two, and two in colour as people read', () => {
    expect(tickOf(null, readSeqs)).toBe('pending')
    expect(tickOf(10, readSeqs)).toBe('sent')
    expect(tickOf(9, readSeqs)).toBe('seen')
    expect(tickOf(4, readSeqs)).toBe('seen')
    expect(tickOf(0, readSeqs)).toBe('read')
  })

  it('should show one tick in a room with nobody else, and in a thread', () => {
    expect(tickOf(3, [])).toBe('sent')
  })

  it('should count readers the same as a plain scan for every seq', () => {
    const many = Array.from({ length: 200 }, (_, index) => ({ user_id: `u${index}`, read_seq: (index * 7) % 50 }))
    const sorted = readSeqsOf(many, 'u0')
    const others = many.filter((receipt) => receipt.user_id !== 'u0')
    for (let seq = 0; seq <= 51; seq += 1) {
      const readers = others.filter((receipt) => receipt.read_seq >= seq).length
      let expected: string = 'seen'
      if (readers === 0) expected = 'sent'
      else if (readers === others.length) expected = 'read'
      expect(tickOf(seq, sorted)).toBe(expected)
    }
  })
})
