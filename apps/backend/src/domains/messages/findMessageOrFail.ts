import type { Target } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import type { Database, Message, Room } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'

/**
 * Reads a message and its room, locking the message's row so an edit and a delete of it happen one at a time.
 */
const findMessageOrFail = async (
  trx: Transaction<Database>,
  messageId: string,
): Promise<{ message: Message; room: Room; target: Target }> => {
  const message = await trx
    .selectFrom('sync.message')
    .selectAll()
    .where('id', '=', messageId)
    .forUpdate()
    .executeTakeFirst()
  if (!message) throw new NotFoundError('message')

  const room = await trx
    .selectFrom('app.room')
    .selectAll()
    .where('id', '=', message.room_id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!room) throw new NotFoundError('message')

  return {
    message,
    room,
    target: { type: 'room', organisationId: room.organisation_id, workspaceId: room.workspace_id, roomId: room.id },
  }
}

export default findMessageOrFail
