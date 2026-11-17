import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

/**
 * Takes the room's next sequence number, shared by its messages and its room events, so the room screen merges the
 * two in one order and read cursors compare one number. The caller holds the room's lock from lockRoom.
 */
const takeNextSeq = async (trx: Transaction<Database>, roomId: string): Promise<number> => {
  const room = await trx
    .updateTable('app.room')
    .set((eb) => ({ last_seq: eb('last_seq', '+', 1) }))
    .where('id', '=', roomId)
    .returning('last_seq')
    .executeTakeFirstOrThrow()

  return room.last_seq
}

export default takeNextSeq
