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
      .innerJoin('sync.message', 'sync.message.id', 'sync.saved_message.message_id')
      .innerJoin('app.room', 'app.room.id', 'sync.saved_message.room_id')
      .selectAll('sync.message')
      .select([
        'sync.saved_message.user_id as saved_by_user_id',
        'sync.saved_message.remind_at',
        'app.room.organisation_id',
      ])
      .where('sync.saved_message.id', '=', savedMessageId)
      .where('sync.saved_message.completed_at', 'is', null)
      .where('app.room.deleted_at', 'is', null)
      .executeTakeFirst()
    if (!saved?.remind_at) return
    if (saved.remind_at.getTime() > Date.now() + 60 * 1000) {
      await db.transaction().execute((trx) => enqueueSavedReminder(trx, { savedMessageId, remindAt: saved.remind_at }))
      return
    }

    const { saved_by_user_id: userId, remind_at: _remindAt, organisation_id: organisationId, ...message } = saved
    const target = {
      type: 'room' as const,
      organisationId,
      workspaceId: message.workspace_id,
      roomId: message.room_id,
    }
    // Someone who lost access to the message since saving it is not reminded of it
    if (!(await canReadMessage(db, await loadActor(db, userId), message, target))) return

    const devices = await findPushDevices(db, { userIds: [userId], workspaceId: null, ignoreQuietHours: true })
    await sendPushes(db, push, devices, {
      kind: PushKind.reminder,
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
