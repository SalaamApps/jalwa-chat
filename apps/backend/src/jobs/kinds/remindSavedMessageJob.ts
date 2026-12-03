import { PushKind } from '@jalwa/shared/pushes'
import type { Transaction } from 'kysely'
import { z } from 'zod'

import type { Database } from '../../database/types.ts'
import canReadMessage from '../../domains/messages/canReadMessage.ts'
import findPushDevices from '../../domains/push/findPushDevices.ts'
import sendPushes from '../../domains/push/sendPushes.ts'
import loadActor from '../../permissions/loadActor.ts'
import enqueue from '../enqueue.ts'
import defineJobKind from '../JobKind.ts'

/**
 * Reminds someone of a message they saved, at the time they chose, quiet hours or not, since they chose it. Only while
 * they can still read it. A reminder moved later adds itself again for the new time, and one cleared, marked done or
 * unsaved does nothing.
 */
const remindSavedMessageJob = defineJobKind({
  name: 'remind_saved_message',
  lane: 'urgent',
  schema: z.object({ savedMessageId: z.string() }),
  maxAttempts: 2,
  leaseMs: 5 * 60 * 1000, // 5 mins
  backoffMs: () => 60 * 1000, // 1 min
  run: async ({ db, push }, { savedMessageId }) => {
    const saved = await db
      .selectFrom('sync.saved_message')
      .select(['user_id', 'room_id', 'message_id', 'remind_at'])
      .where('id', '=', savedMessageId)
      .where('completed_at', 'is', null)
      .executeTakeFirst()
    if (!saved?.remind_at) return
    if (saved.remind_at.getTime() > Date.now() + 60 * 1000) {
      await db.transaction().execute((trx) => enqueueSavedReminder(trx, { savedMessageId, remindAt: saved.remind_at }))
      return
    }

    // Someone who lost access to the message since saving it is not reminded of it
    const actor = await loadActor(db, saved.user_id)
    if (!(await db.transaction().execute((trx) => canReadMessage(trx, actor, saved.message_id)))) return

    const devices = await findPushDevices(db, { userIds: [saved.user_id], workspaceId: null, ignoreQuietHours: true })
    await sendPushes(db, push, devices, {
      kind: PushKind.reminder,
      roomId: saved.room_id,
      messageId: saved.message_id,
      important: false,
    })
  },
})

export default remindSavedMessageJob

/**
 * Adds the reminder for a saved message at the time chosen. One per saved message.
 */
export const enqueueSavedReminder = async (
  trx: Transaction<Database>,
  { savedMessageId, remindAt }: { savedMessageId: string; remindAt: Date | null },
) => {
  if (!remindAt) return
  await enqueue(
    trx,
    remindSavedMessageJob,
    { savedMessageId },
    { key: `remind_saved_message:${savedMessageId}`, dueAt: remindAt },
  )
}
