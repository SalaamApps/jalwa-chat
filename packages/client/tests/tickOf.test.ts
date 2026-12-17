import { describe, expect, it } from 'vitest'

import tickOf, { NO_RECEIPTS, receiptSeqsOf } from '../src/tickOf.ts'

const receipts = [
  { user_id: 'me', read_seq: 9, received_seq: 9 },
  { user_id: 'ali', read_seq: 9, received_seq: 12 },
  { user_id: 'sam', read_seq: 4, received_seq: 11 },
  // A receipt from before received positions synced still counts what was read as received
  { user_id: 'new', read_seq: 6, received_seq: null },
]

describe('receiptSeqsOf', () => {
  it('should list how far everyone else has read and received, lowest first, with reading counted as received', () => {
    expect(receiptSeqsOf(receipts, 'me')).toEqual({ readSeqs: [4, 6, 9], receivedSeqs: [6, 11, 12] })
  })
})

describe('tickOf', () => {
  const seqs = receiptSeqsOf(receipts, 'me')

  it('should go from a clock to one tick, two faint, two, and two in colour', () => {
    expect(tickOf(null, seqs)).toBe('pending')
    expect(tickOf(13, seqs)).toBe('sent')
    // Not on the phone of the one who has read only up to 6
    expect(tickOf(10, seqs)).toBe('sent')
    expect(tickOf(6, receiptSeqsOf([{ user_id: 'ali', read_seq: 2, received_seq: 6 }], 'me'))).toBe('delivered')
    expect(tickOf(9, seqs)).toBe('seen')
    expect(tickOf(4, seqs)).toBe('read')
  })

  it('should show one tick in a room with nobody else, and in a thread', () => {
    expect(tickOf(3, NO_RECEIPTS)).toBe('sent')
  })

  it('should count readers and receivers the same as a plain scan for every seq', () => {
    const many = Array.from({ length: 200 }, (_, index) => ({
      user_id: `u${index}`,
      read_seq: (index * 7) % 50,
      received_seq: ((index * 7) % 50) + (index % 5),
    }))
    const sorted = receiptSeqsOf(many, 'u0')
    const others = many.filter((receipt) => receipt.user_id !== 'u0')
    for (let seq = 0; seq <= 56; seq += 1) {
      const readers = others.filter((receipt) => receipt.read_seq >= seq).length
      const receivers = others.filter((receipt) => receipt.received_seq >= seq).length
      let expected = 'sent'
      if (readers === others.length) expected = 'read'
      else if (readers > 0) expected = 'seen'
      else if (receivers === others.length) expected = 'delivered'
      expect(tickOf(seq, sorted)).toBe(expected)
    }
  })
})
