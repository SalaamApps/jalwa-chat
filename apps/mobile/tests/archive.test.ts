import { describe, expect, it } from 'vitest'

import { archiveReasonOf } from '../src/manage/archive.ts'

const nameOf = (userId: string) => ({ sam: 'Sam Patel', adam: 'Adam Adeyemi' })[userId] ?? 'Someone'

describe('archiveReasonOf', () => {
  it('should say what happened, and who did it when that was not the author', () => {
    expect(archiveReasonOf({ reason: 'edited', author_user_id: 'sam', revised_by_user_id: 'sam' }, nameOf)).toBe(
      'Edited',
    )
    expect(archiveReasonOf({ reason: 'deleted', author_user_id: 'sam', revised_by_user_id: 'adam' }, nameOf)).toBe(
      'Deleted by Adam Adeyemi',
    )
    expect(archiveReasonOf({ reason: 'expired', author_user_id: 'sam', revised_by_user_id: null }, nameOf)).toBe(
      'Expired',
    )
    expect(archiveReasonOf({ reason: 'room_deleted', author_user_id: 'sam', revised_by_user_id: 'adam' }, nameOf)).toBe(
      'Its room was deleted',
    )
    expect(archiveReasonOf({ reason: 'later', author_user_id: 'sam', revised_by_user_id: null }, nameOf)).toBe(
      'Changed',
    )
  })
})
