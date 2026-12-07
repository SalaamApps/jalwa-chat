import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import InvalidIdError from '../../errors/InvalidIdError.ts'
import { enqueueSavedReminder } from '../../jobs/kinds/remindSavedMessageJob.ts'
import assertCan from '../../permissions/assertCan.ts'
import capClientTime from '../messages/capClientTime.ts'
import findReactableMessageOrFail from '../messages/findReactableMessageOrFail.ts'

type SaveMessage = {
  id: string
  messageId: string
  // Null clears the reminder. Left out, saving again keeps it, so an older app that does not send it unsets nothing.
  remindAt?: Date | null
  // When the reminder was marked done. Left out, it stays as it was unless the reminder's time changes.
  completedAt?: Date | null
  savedAt: Date
}

/**
 * Saves a message for the actor, optionally with a time to remind them. Saving again changes the reminder. A reminder
 * marked done stays saved, and is not sent.
 */
const saveMessage = async (
  trx: Transaction<Database>,
  actor: Actor,
  { id, messageId, remindAt, completedAt, savedAt }: SaveMessage,
  options: CanOptions = {},
) => {
  if (id !== makeKeyedId('saved_message', actor.userId, messageId)) throw new InvalidIdError()

  const { message, target } = await findReactableMessageOrFail(trx, actor, messageId)
  assertCan(actor, 'room.read', target, options)

  const existing = await trx
    .selectFrom('sync.saved_message')
    .select(['remind_at', 'completed_at'])
    .where('id', '=', id)
    .executeTakeFirst()
  const remind = remindAt === undefined ? (existing?.remind_at ?? null) : remindAt
  const isSameTime = remind?.getTime() === existing?.remind_at?.getTime()
  // A new time clears done, so an upload that only repeats the time, as a patch does, keeps it. Choosing the same time
  // again does not undo it; the device sends completed_at: null for that.
  const keptCompletedAt = isSameTime ? (existing?.completed_at ?? null) : null
  const completed = completedAt === undefined ? keptCompletedAt : completedAt

  // Marked done from a notification, or a device, after the message was unsaved: done needs a reminder, so nothing's saved
  if (!existing && completed && !remind) return

  await trx
    .insertInto('sync.saved_message')
    .values({
      id,
      user_id: actor.userId,
      message_id: messageId,
      room_id: message.room_id,
      remind_at: remind,
      completed_at: completed,
      saved_at: capClientTime(savedAt, new Date()),
    })
    .onConflict((conflict) => conflict.column('id').doUpdateSet({ remind_at: remind, completed_at: completed }))
    .execute()

  // Only a reminder newly set or undone is queued, so repeating one that was sent does not send it again
  const wasWaiting = existing && isSameTime && !existing.completed_at
  if (remind && !completed && !wasWaiting) await enqueueSavedReminder(trx, { savedMessageId: id, remindAt: remind })
}

export default saveMessage
