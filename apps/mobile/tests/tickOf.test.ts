import { describe, expect, it } from 'vitest'

import tickOf from '../src/room/tickOf.ts'

const receipts = [
  { user_id: 'me', read_seq: 9 },
  { user_id: 'ali', read_seq: 9 },
  { user_id: 'sam', read_seq: 4 },
]

describe('tickOf', () => {
  it('should go from a clock to one tick, two, and two in colour as people read', () => {
    expect(tickOf(null, { userId: 'me', receipts })).toBe('pending')
    expect(tickOf(10, { userId: 'me', receipts })).toBe('sent')
    expect(tickOf(9, { userId: 'me', receipts })).toBe('seen')
    expect(tickOf(4, { userId: 'me', receipts })).toBe('read')
  })
})
