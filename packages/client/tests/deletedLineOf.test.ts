import { describe, expect, it } from 'vitest'

import deletedLineOf from '../src/deletedLineOf.ts'

const names = { userId: 'me', nameOf: (userId: string) => (userId === 'admin' ? 'Aisha' : 'Someone') }

describe('deletedLineOf', () => {
  it('should name whoever deleted another person’s message', () => {
    expect(deletedLineOf({ author_user_id: 'mo', deleted_by_user_id: 'admin' }, names)).toBe(
      'This message was deleted by Aisha',
    )
    expect(deletedLineOf({ author_user_id: 'mo', deleted_by_user_id: 'me' }, names)).toBe(
      'This message was deleted by you',
    )
  })

  it('should name no one when its author deleted it, or no one is known', () => {
    expect(deletedLineOf({ author_user_id: 'mo', deleted_by_user_id: 'mo' }, names)).toBe('This message was deleted')
    expect(deletedLineOf({ author_user_id: 'mo', deleted_by_user_id: null }, names)).toBe('This message was deleted')
  })
})
