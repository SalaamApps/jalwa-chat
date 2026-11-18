import type { Actor } from '@jalwa/shared/permissions/Actor'
import canReadPeriod from '@jalwa/shared/permissions/canReadPeriod'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import MessageDeletedError from '../../errors/MessageDeletedError.ts'
import ParentMissingError from '../../errors/ParentMissingError.ts'

/**
 * Reads the message that a reaction, vote or pin hangs from, with its room's ids. A message that is gone means the
 * row hanging from it cannot be written, so it is refused as a missing parent. Holds the message's row until the
 * transaction ends, so a delete running at the same time either waits and removes the new row, or goes first and
 * this sees it.
 *
 * A message from a history period the actor cannot read is missing too, as far as they are concerned.
 */
const findReactableMessageOrFail = async (trx: Transaction<Database>, actor: Actor, messageId: string) => {
  const row = await trx
    .selectFrom('sync.message')
    .select(['id', 'room_id', 'workspace_id', 'room_period_id', 'week', 'deleted_at'])
    .where('id', '=', messageId)
    .forShare()
    .executeTakeFirst()
  if (!row) throw new ParentMissingError()
  if (!canReadPeriod(actor, row.room_id, row.room_period_id)) throw new ParentMissingError()

  const room = await trx
    .selectFrom('app.room')
    .select('organisation_id')
    .where('id', '=', row.room_id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!room) throw new ParentMissingError()
  if (row.deleted_at) throw new MessageDeletedError()

  const message = { ...row, organisation_id: room.organisation_id }

  return {
    message,
    target: {
      type: 'room' as const,
      organisationId: message.organisation_id,
      workspaceId: message.workspace_id,
      roomId: message.room_id,
    },
  }
}

export default findReactableMessageOrFail
