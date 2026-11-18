import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

const PREVIEW_MAX_LENGTH = 200

/**
 * Recomputes a room's summary from its newest message, outside threads, for the room list of admins whose devices do
 * not hold every room. Kept only in workspaces that limit what admins hold, so nothing is written where nobody reads
 * it. A room with no messages has a summary with none.
 */
const projectRoomSummary = async (trx: Transaction<Database>, roomId: string) => {
  const room = await trx
    .selectFrom('app.room')
    .innerJoin('app.workspace', 'app.workspace.id', 'app.room.workspace_id')
    .select(['app.room.workspace_id', 'app.workspace.admins_hold_all'])
    .where('app.room.id', '=', roomId)
    .where('app.room.deleted_at', 'is', null)
    .executeTakeFirst()
  if (!room || room.admins_hold_all) return

  const last = await trx
    .selectFrom('sync.message')
    .select(['id', 'seq', 'author_user_id', 'content', 'created_at'])
    .where('room_id', '=', roomId)
    .where('thread_id', 'is', null)
    .orderBy('seq', 'desc')
    .limit(1)
    .executeTakeFirst()

  const values = {
    workspace_id: room.workspace_id,
    last_message_id: last?.id ?? null,
    last_seq: last?.seq ?? 0,
    last_author_user_id: last?.author_user_id ?? null,
    last_content: last ? last.content.slice(0, PREVIEW_MAX_LENGTH) : null,
    last_message_at: last?.created_at ?? null,
  }
  const current = await trx
    .selectFrom('sync.room_summary')
    .select(['id', 'last_message_id', 'last_content'])
    .where('room_id', '=', roomId)
    .executeTakeFirst()
  // Every write is downloaded by the workspace's admins, so an unchanged summary is left alone
  if (current?.last_message_id === values.last_message_id && current.last_content === values.last_content) return

  await trx
    .insertInto('sync.room_summary')
    .values({ room_id: roomId, ...values })
    .onConflict((conflict) => conflict.column('room_id').doUpdateSet(values))
    .execute()
}

export default projectRoomSummary
