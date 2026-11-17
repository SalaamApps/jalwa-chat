import { z } from 'zod'

import projectRoomReceipts from '../../domains/reading/projectRoomReceipts.ts'
import defineJobKind from '../JobKind.ts'

export const RECEIPTS_DELAY_MS = 3 * 1000 // 3 secs

// Brings a room's receipts in step with its cursors, at most once every few seconds per room
const projectRoomReceiptsJob = defineJobKind({
  name: 'project_room_receipts',
  lane: 'urgent',
  schema: z.object({ roomId: z.uuid() }),
  maxAttempts: 5,
  leaseMs: 30 * 1000, // 30 secs
  backoffMs: (attempts) => attempts * 5 * 1000, // 5 secs, 10, 15...
  run: async ({ db }, { roomId }) => {
    await db.transaction().execute((trx) => projectRoomReceipts(trx, { roomId }))
  },
})

export default projectRoomReceiptsJob
