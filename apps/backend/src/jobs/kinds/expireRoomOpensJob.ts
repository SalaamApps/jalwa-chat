import { z } from 'zod'

import projectRoomReaders from '../../domains/projections/projectRoomReaders.ts'
import projectTaskAccess from '../../domains/projections/projectTaskAccess.ts'
import defineJobKind from '../JobKind.ts'

// How long an admin keeps a room they opened without joining
const OPENED_ROOM_KEEP_MS = 14 * 24 * 60 * 60 * 1000 // 14 days

/**
 * Every hour: takes rooms admins opened without joining off their devices 14 days after they last opened them, one
 * room per transaction.
 */
const expireRoomOpensJob = defineJobKind({
  name: 'expire_room_opens',
  lane: 'bulk',
  schema: z.object({}),
  maxAttempts: 3,
  leaseMs: 10 * 60 * 1000, // 10 mins
  backoffMs: () => 5 * 60 * 1000, // 5 mins
  everyMs: 60 * 60 * 1000, // 1 hour
  run: async ({ db }) => {
    const expired = await db
      .selectFrom('app.room_opened')
      .select(['room_id', 'user_id'])
      .where('last_opened_at', '<', new Date(Date.now() - OPENED_ROOM_KEEP_MS))
      .execute()

    for (const [roomId, rows] of Map.groupBy(expired, (row) => row.room_id)) {
      const userIds = rows.map((row) => row.user_id)
      await db.transaction().execute(async (trx) => {
        await trx
          .deleteFrom('app.room_opened')
          .where('room_id', '=', roomId)
          .where('user_id', 'in', userIds)
          .where('last_opened_at', '<', new Date(Date.now() - OPENED_ROOM_KEEP_MS))
          .execute()
        await projectRoomReaders(trx, { roomId, userIds })
        await projectTaskAccess(trx, { roomId, userIds })
      })
    }
  },
})

export default expireRoomOpensJob
