import type { Transaction } from 'kysely'
import { z } from 'zod'

import type { Database } from '../../database/types.ts'
import findPushDevices from '../../domains/push/findPushDevices.ts'
import renderPushText from '../../domains/push/renderPushText.ts'
import sendPushes from '../../domains/push/sendPushes.ts'
import enqueue from '../enqueue.ts'
import defineJobKind from '../JobKind.ts'

/**
 * Reminds someone of a message they saved, at the time they chose, quiet hours or not, since they chose it. A
 * reminder moved later adds itself again for the new time, and one cleared or unsaved does nothing.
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
      .innerJoin('sync.message', 'sync.message.id', 'sync.saved_message.message_id')
      .innerJoin('app.room', 'app.room.id', 'sync.saved_message.room_id')
      .selectAll('sync.message')
      .select([
        'sync.saved_message.user_id as saved_by_user_id',
        'sync.saved_message.remind_at',
        'app.room.name as room_name',
      ])
      .where('sync.saved_message.id', '=', savedMessageId)
      .where('app.room.deleted_at', 'is', null)
      .executeTakeFirst()
    if (!saved?.remind_at) return
    if (saved.remind_at.getTime() > Date.now() + 60 * 1000) {
      await db.transaction().execute((trx) => enqueueSavedReminder(trx, { savedMessageId, remindAt: saved.remind_at }))
      return
    }

    const { saved_by_user_id: userId, remind_at: _remindAt, room_name: roomName, ...message } = saved
    const devices = await findPushDevices(db, { userIds: [userId], workspaceId: null, ignoreQuietHours: true })
    const { title, body } = await renderPushText(db, message, roomName)
    await sendPushes(db, push, devices, {
      title: `Reminder: ${title}`,
      body,
      roomId: message.room_id,
      messageId: message.id,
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
