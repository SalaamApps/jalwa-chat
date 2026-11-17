import type { Transaction } from 'kysely'

import type { Database, Room } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'

/**
 * Locks the room's row until the transaction ends and returns it. Posting, granting and revoking access all take this
 * lock, so they happen one at a time per room and never disagree about who was in it when.
 */
const lockRoom = async (trx: Transaction<Database>, roomId: string): Promise<Room> => {
  const room = await trx
    .selectFrom('app.room')
    .selectAll()
    .where('id', '=', roomId)
    .where('deleted_at', 'is', null)
    .forUpdate()
    .executeTakeFirst()

  if (!room) throw new NotFoundError('room')
  return room
}

export default lockRoom
