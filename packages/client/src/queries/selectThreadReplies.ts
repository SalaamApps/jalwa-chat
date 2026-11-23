import { type Kysely, sql } from 'kysely'

import type { Database } from '../schema.ts'
import type { MessageRow } from './selectRoomMessages.ts'

type SelectThreadReplies = {
  threadId: string
  // In a task's thread, whose private thread it is. Null for a thread everyone reads.
  threadUserId: string | null
}

// The replies in a thread, oldest first, with ones still on their way to the backend last
const selectThreadReplies = (db: Kysely<Database>, { threadId, threadUserId }: SelectThreadReplies) =>
  db
    .selectFrom('message')
    .selectAll()
    .where('thread_id', '=', threadId)
    .where((eb) => (threadUserId ? eb('thread_user_id', '=', threadUserId) : eb('thread_user_id', 'is', null)))
    .orderBy(sql`coalesce(seq, 9e15)`)
    .orderBy('client_created_at')
    .$castTo<MessageRow>()

export default selectThreadReplies
