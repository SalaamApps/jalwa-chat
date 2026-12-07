import { PushKind } from '@jalwa/shared/pushes'
import { z } from 'zod'

import findPushDevices from '../../domains/push/findPushDevices.ts'
import findPushRecipients from '../../domains/push/findPushRecipients.ts'
import sendPushes from '../../domains/push/sendPushes.ts'
import enqueue from '../enqueue.ts'
import defineJobKind from '../JobKind.ts'

// How long after an @important message each reminder goes to whoever has not read it
export const IMPORTANT_REMINDER_AFTER_MS = [2 * 60 * 60 * 1000, 24 * 60 * 60 * 1000] // 2 hours, then a day

/**
 * Reminds whoever has not read an @important message yet, by the same rules as its push, except that quiet hours
 * hold it back: someone in theirs then is not reminded this round. Adds the next round until there are none left. An
 * edit that takes @important out, or a delete, ends the reminders.
 */
const remindImportantJob = defineJobKind({
  name: 'remind_important',
  lane: 'urgent',
  schema: z.object({ messageId: z.uuid(), round: z.int().min(0) }),
  maxAttempts: 2,
  leaseMs: 5 * 60 * 1000, // 5 mins
  backoffMs: () => 60 * 1000, // 1 min
  run: async ({ db, push }, { messageId, round }) => {
    const message = await db
      .selectFrom('sync.message')
      .selectAll()
      .where('id', '=', messageId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst()
    const room = message
      ? await db
          .selectFrom('app.room')
          .select('id')
          .where('id', '=', message.room_id)
          .where('deleted_at', 'is', null)
          .executeTakeFirst()
      : undefined
    if (!message || !room) return

    const { userIds, important } = await findPushRecipients(db, message)
    if (!important) return

    const devices = await findPushDevices(db, { userIds, workspaceId: message.workspace_id, ignoreQuietHours: false })
    await sendPushes(db, push, devices, {
      kind: PushKind.important,
      roomId: message.room_id,
      messageId: message.id,
      important: true,
    })

    const nextAfterMs = IMPORTANT_REMINDER_AFTER_MS[round + 1]
    if (nextAfterMs !== undefined) {
      await db
        .transaction()
        .execute((trx) =>
          enqueue(
            trx,
            remindImportantJob,
            { messageId, round: round + 1 },
            { dueAt: new Date(message.created_at.getTime() + nextAfterMs) },
          ),
        )
    }
  },
})

export default remindImportantJob
