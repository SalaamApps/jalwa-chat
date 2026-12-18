import type { Transaction } from 'kysely'

import type { Database, Room } from '../../database/types.ts'
import isMainAccountOf from '../todos/isMainAccountOf.ts'

/**
 * Brings a support conversation's row in the admins' inbox in step with its newest message. The person is waiting
 * for an answer while they, or their main account, spoke last.
 */
const projectSupportConversation = async (trx: Transaction<Database>, room: Room) => {
  if (!room.support_user_id) return

  const last = await trx
    .selectFrom('sync.message')
    .select(['author_user_id', 'created_at'])
    .where('room_id', '=', room.id)
    .orderBy('seq', 'desc')
    .limit(1)
    .executeTakeFirst()

  const waiting = last
    ? last.author_user_id === room.support_user_id ||
      (await isMainAccountOf(trx, last.author_user_id, {
        linkedUserId: room.support_user_id,
        workspaceId: room.workspace_id,
      }))
    : false
  const values = { last_message_at: last?.created_at ?? null, waiting }

  await trx
    .insertInto('sync.support_conversation')
    .values({ room_id: room.id, workspace_id: room.workspace_id, user_id: room.support_user_id, ...values })
    // Every write is downloaded by the workspace's admins, so an unchanged row is left alone
    .onConflict((conflict) =>
      conflict
        .column('room_id')
        .doUpdateSet(values)
        .where((eb) =>
          eb.or([
            eb('sync.support_conversation.last_message_at', 'is distinct from', values.last_message_at),
            eb('sync.support_conversation.waiting', 'is distinct from', values.waiting),
          ]),
        ),
    )
    .execute()
}

export default projectSupportConversation
