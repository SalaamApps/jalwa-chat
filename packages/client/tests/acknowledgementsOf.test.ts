import { describe, expect, it } from 'vitest'

import acknowledgementsOf from '../src/acknowledgementsOf.ts'

describe('acknowledgementsOf', () => {
  const members = [{ user_id: 'author' }, { user_id: 'jane' }, { user_id: 'sam' }]

  it('should count the members but the author', () => {
    expect(
      acknowledgementsOf({ members, authorUserId: 'author', acknowledgedUserIds: ['sam'], userId: 'author' }),
    ).toEqual({ isAcknowledged: false, count: 1, total: 2 })
  })

  it('should leave out someone who acknowledged and has since left', () => {
    expect(
      acknowledgementsOf({ members, authorUserId: 'author', acknowledgedUserIds: ['gone', 'jane'], userId: 'jane' }),
    ).toEqual({ isAcknowledged: true, count: 1, total: 2 })
  })
})
