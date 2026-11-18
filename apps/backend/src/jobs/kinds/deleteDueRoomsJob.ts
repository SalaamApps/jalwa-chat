import { z } from 'zod'

import deleteRoom from '../../domains/rooms/deleteRoom.ts'
import defineJobKind from '../JobKind.ts'

const BATCH_SIZE = 100

/**
 * Every minute: deletes rooms whose chosen day has come. Each room is its own transaction, and one that fails is
 * logged and left for the next run.
 */
const deleteDueRoomsJob = defineJobKind({
  name: 'delete_due_rooms',
  lane: 'bulk',
  schema: z.object({}),
  maxAttempts: 3,
  leaseMs: 5 * 60 * 1000, // 5 mins
  backoffMs: () => 60 * 1000, // 1 min
  everyMs: 60 * 1000, // 1 min
  run: async ({ db }) => {
    const due = await db
      .selectFrom('app.room')
      .select('id')
      .where('delete_at', '<=', new Date())
      .where('deleted_at', 'is', null)
      .orderBy('delete_at')
      .limit(BATCH_SIZE)
      .execute()

    for (const room of due) {
      try {
        await db.transaction().execute(async (trx) => {
          // Taken again under the lock, since the day may have been moved since
          const stillDue = await trx
            .selectFrom('app.room')
            .select('id')
            .where('id', '=', room.id)
            .where('delete_at', '<=', new Date())
            .where('deleted_at', 'is', null)
            .forUpdate()
            .executeTakeFirst()
          if (stillDue) await deleteRoom(trx, { roomId: room.id, deletedByUserId: null })
        })
      } catch (error) {
        console.error('[JOBS] Could not delete a room', room.id, error)
      }
    }
  },
})

export default deleteDueRoomsJob
