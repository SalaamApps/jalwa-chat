import makeReadCursorId from '@jalwa/shared/ids/makeReadCursorId'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

type SelectReadCursor = { userId: string; roomId: string; threadId: string | null; threadUserId?: string | null }

// How far the person has read a room, one thread, or one person's private thread on a task
const selectReadCursor = (db: Kysely<Database>, { userId, roomId, threadId, threadUserId = null }: SelectReadCursor) =>
  db
    .selectFrom('read_cursor')
    .select(['room_id', 'thread_id', 'thread_user_id', 'read_seq'])
    .where('id', '=', makeReadCursorId(userId, roomId, threadId, threadUserId))

export default selectReadCursor
