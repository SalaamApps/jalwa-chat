import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import InvalidIdError from '../../errors/InvalidIdError.ts'
import NotAcknowledgeableError from '../../errors/NotAcknowledgeableError.ts'
import assertCan from '../../permissions/assertCan.ts'
import capClientTime from '../messages/capClientTime.ts'
import findReactableMessageOrFail from '../messages/findReactableMessageOrFail.ts'

type AcknowledgeMessage = {
  id: string
  messageId: string
  acknowledgedAt: Date
}

/**
 * Records that the actor has seen and taken in someone else's @important message, which stops its reminders to them
 * and tells its sender. Once only: acknowledging again keeps the first time.
 */
const acknowledgeMessage = async (
  trx: Transaction<Database>,
  actor: Actor,
  { id, messageId, acknowledgedAt }: AcknowledgeMessage,
  options: CanOptions = {},
) => {
  if (id !== makeKeyedId('message_acknowledgement', messageId, actor.userId)) throw new InvalidIdError()

  const { message, target } = await findReactableMessageOrFail(trx, actor, messageId)
  assertCan(actor, 'room.read', target, options)
  if (message.author_user_id === actor.userId || message.thread_id || message.thread_user_id) {
    throw new NotAcknowledgeableError()
  }

  const important = await trx
    .selectFrom('app.mention')
    .select('message_id')
    .where('message_id', '=', messageId)
    .where('user_id', 'is', null)
    .where('important', '=', true)
    .executeTakeFirst()
  if (!important) throw new NotAcknowledgeableError()

  await trx
    .insertInto('sync.message_acknowledgement')
    .values({
      id,
      message_id: messageId,
      room_id: message.room_id,
      workspace_id: message.workspace_id,
      room_period_id: message.room_period_id,
      week: message.week,
      user_id: actor.userId,
      acknowledged_at: capClientTime(acknowledgedAt, new Date()),
    })
    .onConflict((conflict) => conflict.column('id').doNothing())
    .execute()
}

export default acknowledgeMessage
