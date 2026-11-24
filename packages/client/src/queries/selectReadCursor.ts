import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

type SelectReadCursor = { userId: string; roomId: string; threadId: string | null }

// How far the person has read a room, or one thread
const selectReadCursor = (db: Kysely<Database>, { userId, roomId, threadId }: SelectReadCursor) =>
  db
    .selectFrom('read_cursor')
    .select(['room_id', 'thread_id', 'read_seq'])
    .where('id', '=', makeKeyedId('read_cursor', userId, roomId, threadId ?? 'room'))

export default selectReadCursor
