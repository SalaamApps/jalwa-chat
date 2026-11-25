import makeReadCursorId from '@jalwa/shared/ids/makeReadCursorId'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'
import upsert from './_upsert.ts'

type MarkRead = {
  userId: string
  roomId: string
  threadId: string | null
  // In a task's private thread, whose it is
  threadUserId?: string | null
  seq: number
}

// Moves the person's read cursor for a room, or one thread, up to a message. It never moves back.
const markRead = async (db: Kysely<Database>, { userId, roomId, threadId, threadUserId = null, seq }: MarkRead) => {
  const id = makeReadCursorId(userId, roomId, threadId, threadUserId)
  await db.transaction().execute(async (trx) => {
    const cursor = await trx.selectFrom('read_cursor').select('read_seq').where('id', '=', id).executeTakeFirst()
    if ((cursor?.read_seq ?? 0) >= seq) return
    await upsert(trx, 'read_cursor', id, {
      user_id: userId,
      room_id: roomId,
      thread_id: threadId,
      thread_user_id: threadUserId,
      read_seq: seq,
      received_seq: seq,
    })
  })
}

export default markRead
