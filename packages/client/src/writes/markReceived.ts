import makeReadCursorId from '@jalwa/shared/ids/makeReadCursorId'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

type MarkReceived = {
  userId: string
  // Each room with the seq of its newest message on the device
  rooms: { room_id: string; newest_seq: number }[]
}

/**
 * Moves the person's received cursor in each room up to the newest message on the device, so its sender's ticks say it
 * reached them. Never moves back, and leaves the read position as it is.
 */
const markReceived = async (db: Kysely<Database>, { userId, rooms }: MarkReceived) => {
  await db.transaction().execute(async (trx) => {
    for (const room of rooms) {
      const id = makeReadCursorId(userId, room.room_id, null, null)
      const cursor = await trx.selectFrom('read_cursor').select('received_seq').where('id', '=', id).executeTakeFirst()
      // The server makes a member's cursor as they join, so one not here yet is still on its way
      if (!cursor || (cursor.received_seq ?? 0) >= room.newest_seq) continue
      await trx.updateTable('read_cursor').set({ received_seq: room.newest_seq }).where('id', '=', id).execute()
    }
  })
}

export default markReceived
