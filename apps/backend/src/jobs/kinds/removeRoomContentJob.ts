import { MessageRevisionReason } from '@jalwa/shared/messages'
import { z } from 'zod'

import removeMessages from '../../domains/messages/removeMessages.ts'
import defineJobKind from '../JobKind.ts'

const BATCH_SIZE = 500

/**
 * Removes a deleted room's messages, archiving each, in batches of their own transactions, then everything else kept
 * by room. Stopping part way loses nothing: the next attempt carries on from what is left.
 */
const removeRoomContentJob = defineJobKind({
  name: 'remove_room_content',
  lane: 'bulk',
  schema: z.object({ roomId: z.uuid() }),
  maxAttempts: 10,
  alertOnFailure: true,
  leaseMs: 15 * 60 * 1000, // 15 mins
  backoffMs: (attempts) => Math.min(attempts, 10) * 60 * 1000,
  run: async ({ db }, { roomId }) => {
    const room = await db
      .selectFrom('app.room')
      .select('id')
      .where('id', '=', roomId)
      .where('deleted_at', 'is not', null)
      .executeTakeFirst()
    if (!room) return

    for (;;) {
      const removed = await db.transaction().execute(async (trx) => {
        const messages = await trx
          .selectFrom('sync.message')
          .selectAll()
          .where('room_id', '=', roomId)
          .orderBy('seq')
          .limit(BATCH_SIZE)
          .forUpdate()
          .execute()
        await removeMessages(trx, messages, { reason: MessageRevisionReason.roomDeleted })
        return messages.length
      })
      if (removed < BATCH_SIZE) break
    }

    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('sync.room_event').where('room_id', '=', roomId).execute()
      await trx.deleteFrom('sync.read_cursor').where('room_id', '=', roomId).execute()
      await trx.deleteFrom('sync.room_receipt').where('room_id', '=', roomId).execute()
      await trx.deleteFrom('sync.room_preference').where('room_id', '=', roomId).execute()
      await trx.deleteFrom('sync.support_conversation').where('room_id', '=', roomId).execute()
      await trx.deleteFrom('sync.room_summary').where('room_id', '=', roomId).execute()
      await trx.deleteFrom('app.room_label').where('room_id', '=', roomId).execute()
      await trx.deleteFrom('app.room_person_label').where('room_id', '=', roomId).execute()
      await trx.deleteFrom('app.room_opened').where('room_id', '=', roomId).execute()
    })
  },
})

export default removeRoomContentJob
