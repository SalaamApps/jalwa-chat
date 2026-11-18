import { z } from 'zod'

import moveMembersToCurrentPeriod from '../../domains/rooms/moveMembersToCurrentPeriod.ts'
import defineJobKind from '../JobKind.ts'

// Moves a room's member rows into the history period that just started
const moveMembersToPeriodJob = defineJobKind({
  name: 'move_members_to_period',
  lane: 'urgent',
  schema: z.object({ roomId: z.uuid() }),
  maxAttempts: 10,
  alertOnFailure: true,
  leaseMs: 5 * 60 * 1000, // 5 mins
  backoffMs: (attempts) => attempts * 30 * 1000, // 30 secs, 1 min, 1.5...
  run: async ({ db }, { roomId }) => {
    await moveMembersToCurrentPeriod(db, roomId)
  },
})

export default moveMembersToPeriodJob
