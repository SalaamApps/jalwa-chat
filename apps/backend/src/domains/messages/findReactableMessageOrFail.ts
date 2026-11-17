import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import MessageDeletedError from '../../errors/MessageDeletedError.ts'
import ParentMissingError from '../../errors/ParentMissingError.ts'

/**
 * Reads the message that a reaction, vote or pin hangs from, with its room's ids. A message that is gone means the
 * row hanging from it cannot be written, so it is refused as a missing parent.
 */
const findReactableMessageOrFail = async (trx: Transaction<Database>, messageId: string) => {
  const message = await trx
    .selectFrom('sync.message')
    .innerJoin('app.room', 'app.room.id', 'sync.message.room_id')
    .select([
      'sync.message.id',
      'sync.message.room_id',
      'sync.message.workspace_id',
      'sync.message.week',
      'sync.message.deleted_at',
      'app.room.organisation_id',
    ])
    .where('sync.message.id', '=', messageId)
    .where('app.room.deleted_at', 'is', null)
    .executeTakeFirst()

  if (!message) throw new ParentMissingError()
  if (message.deleted_at) throw new MessageDeletedError()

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
