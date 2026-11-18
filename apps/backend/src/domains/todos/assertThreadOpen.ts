import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import ThreadClosedError from '../../errors/ThreadClosedError.ts'

/**
 * Refuses a new reply, edit, reaction, response or review in the private thread of someone no longer in the room,
 * so nothing new reaches them. They keep reading what is there while they stay in the workspace.
 */
const assertThreadOpen = async (
  trx: Transaction<Database>,
  { roomId, threadUserId }: { roomId: string; threadUserId: string },
) => {
  const member = await trx
    .selectFrom('sync.room_member')
    .select('id')
    .where('room_id', '=', roomId)
    .where('user_id', '=', threadUserId)
    .where('left_at', 'is', null)
    .executeTakeFirst()
  if (!member) throw new ThreadClosedError()
}

export default assertThreadOpen
