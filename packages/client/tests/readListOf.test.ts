import { describe, expect, it } from 'vitest'

import readListOf from '../src/readListOf.ts'

const person = (userId: string, hasSignedIn = true) => ({ user_id: userId, has_signed_in: hasSignedIn ? 1 : 0 })
const others = [person('ann'), person('ben'), person('cal'), person('dee', false)]
const receipts = [
  { user_id: 'ann', read_seq: 10 },
  { user_id: 'ben', read_seq: 4 },
  { user_id: 'cal', read_seq: 9 },
]
const idsOf = (list: ReturnType<typeof readListOf>) =>
  Object.fromEntries(Object.entries(list).map(([key, people]) => [key, people.map((one) => one.user_id)]))

describe('readListOf', () => {
  it('should split who read a message from who has not, and set apart who never signed in', () => {
    expect(idsOf(readListOf({ others, receipts, seq: 9, acknowledgedUserIds: null }))).toEqual({
      acknowledged: [],
      readers: ['ann', 'cal'],
      waiting: ['ben'],
      neverSignedIn: ['dee'],
    })
  })

  it('should count someone who acknowledged an important message as done, even before their read syncs', () => {
    expect(idsOf(readListOf({ others, receipts, seq: 9, acknowledgedUserIds: ['ann', 'ben'] }))).toEqual({
      acknowledged: ['ann', 'ben'],
      readers: ['cal'],
      waiting: [],
      neverSignedIn: ['dee'],
    })
  })

  it('should have nobody read a message still on its way', () => {
    expect(idsOf(readListOf({ others, receipts, seq: null, acknowledgedUserIds: null })).readers).toEqual([])
  })
})
