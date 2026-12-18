import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import InvalidIdError from '../../errors/InvalidIdError.ts'
import PrivateThreadError from '../../errors/PrivateThreadError.ts'
import assertCan from '../../permissions/assertCan.ts'
import findReactableMessageOrFail from '../messages/findReactableMessageOrFail.ts'

/**
 * Pins a message in its room. A pin is a row of its own, never a column on the message, so pinning changes nothing
 * on the message. Its id is made from the message, so pinning twice, from any device, adds one pin.
 */
const pinMessage = async (
  trx: Transaction<Database>,
  actor: Actor,
  { id, messageId }: { id: string; messageId: string },
  options: CanOptions = {},
) => {
  if (id !== makeKeyedId('message_pin', messageId)) throw new InvalidIdError()

  const { message, target } = await findReactableMessageOrFail(trx, actor, messageId)
  if (message.thread_user_id) throw new PrivateThreadError()
  assertCan(actor, 'message.pin', target, options)

  const pinned = await trx
    .insertInto('sync.message_pin')
    .values({
      id,
      message_id: messageId,
      room_id: message.room_id,
      workspace_id: message.workspace_id,
      room_period_id: message.room_period_id,
      week: message.week,
      pinned_by_user_id: actor.userId,
    })
    .onConflict((conflict) => conflict.column('id').doNothing())
    .returning('id')
    .executeTakeFirst()
  if (!pinned) return

  await recordAuditEvent(trx, {
    organisationId: target.organisationId,
    workspaceId: target.workspaceId,
    actorUserId: actor.userId,
    action: 'message.pin',
    subjectType: 'message',
    subjectId: messageId,
    details: { roomId: message.room_id },
  })
}

export default pinMessage
