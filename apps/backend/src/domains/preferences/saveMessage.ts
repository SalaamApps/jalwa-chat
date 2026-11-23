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
  // When the reminder was marked done. Left out, setting the reminder again clears it.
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

  await trx
    .insertInto('sync.saved_message')
    .values({
      id,
      user_id: actor.userId,
      message_id: messageId,
      room_id: message.room_id,
      remind_at: remindAt ?? null,
      completed_at: completedAt ?? null,
      saved_at: capClientTime(savedAt, new Date()),
    })
    .onConflict((conflict) => {
      if (remindAt !== undefined) {
        return conflict.column('id').doUpdateSet({ remind_at: remindAt, completed_at: completedAt ?? null })
      }
      if (completedAt !== undefined) return conflict.column('id').doUpdateSet({ completed_at: completedAt })
      return conflict.column('id').doNothing()
    })
    .execute()

  if (remindAt && !completedAt) await enqueueSavedReminder(trx, { savedMessageId: id, remindAt })
}

export default saveMessage
