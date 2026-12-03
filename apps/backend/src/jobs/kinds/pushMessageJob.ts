import { PushKind } from '@jalwa/shared/pushes'
import { z } from 'zod'

import findPushDevices from '../../domains/push/findPushDevices.ts'
import findPushRecipients from '../../domains/push/findPushRecipients.ts'
import sendPushes from '../../domains/push/sendPushes.ts'
import defineJobKind from '../JobKind.ts'

/**
 * Pushes a new message to the devices that should hear about it. A message removed or deleted before this runs pushes nothing. Tried once more on
 * failure, since a retry may push to some devices twice.
 */
const pushMessageJob = defineJobKind({
  name: 'push_message',
  lane: 'urgent',
  schema: z.object({ messageId: z.uuid() }),
  maxAttempts: 2,
  leaseMs: 5 * 60 * 1000, // 5 mins
  backoffMs: () => 30 * 1000, // 30 secs
  run: async ({ db, push }, { messageId }) => {
    const message = await db
      .selectFrom('sync.message')
      .selectAll()
      .where('id', '=', messageId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst()
    if (!message) return
    const room = await db
      .selectFrom('app.room')
      .select('id')
      .where('id', '=', message.room_id)
      .where('deleted_at', 'is', null)
      .executeTakeFirst()
    if (!room) return

    const { userIds, important } = await findPushRecipients(db, message)
    const devices = await findPushDevices(db, {
      userIds,
      workspaceId: message.workspace_id,
      ignoreQuietHours: important,
    })
    await sendPushes(db, push, devices, {
      kind: PushKind.message,
      roomId: message.room_id,
      messageId: message.id,
      important,
    })
  },
})

export default pushMessageJob
