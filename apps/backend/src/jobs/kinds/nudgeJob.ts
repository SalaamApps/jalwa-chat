import { PushKind } from '@jalwa/shared/pushes'
import { z } from 'zod'

import canBeNudged from '../../domains/nudges/canBeNudged.ts'
import findPushDevices from '../../domains/push/findPushDevices.ts'
import sendPushes from '../../domains/push/sendPushes.ts'
import findRoomTargetOrFail from '../../domains/rooms/findRoomTargetOrFail.ts'
import defineJobKind from '../JobKind.ts'

/**
 * Sends a nudge's push to the person's phones, unless they are in their quiet hours, which a nudge respects, or the
 * message has gone, or they read it or can't any more, since it was asked for.
 */
const nudgeJob = defineJobKind({
  name: 'nudge',
  lane: 'urgent',
  schema: z.object({ messageId: z.uuid(), userId: z.uuid() }),
  maxAttempts: 2,
  leaseMs: 60 * 1000, // 1 min
  backoffMs: () => 30 * 1000, // 30 secs
  run: async ({ db, push }, { messageId, userId }) => {
    const message = await db
      .selectFrom('sync.message')
      .selectAll()
      .where('id', '=', messageId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst()
    if (!message) return
    const { target } = await findRoomTargetOrFail(db, message.room_id)
    if (!(await canBeNudged(db, message, target, userId))) return

    const devices = await findPushDevices(db, {
      userIds: [userId],
      workspaceId: message.workspace_id,
      ignoreQuietHours: false,
    })
    await sendPushes(db, push, devices, {
      kind: PushKind.nudge,
      roomId: message.room_id,
      messageId: message.id,
      important: false,
    })
  },
})

export default nudgeJob
