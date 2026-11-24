import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

type SetPinned = { messageId: string; roomId: string; workspaceId: string; userId: string; isPinned: boolean }

// Pins a message in its room, or unpins it. A message has one pin, whoever pinned it.
const setPinned = async (db: Kysely<Database>, { messageId, roomId, workspaceId, userId, isPinned }: SetPinned) => {
  if (!isPinned) {
    // By what the row is rather than its id, so a row with any id goes
    await db.deleteFrom('message_pin').where('message_id', '=', messageId).execute()
    return
  }
  await db
    .insertInto('message_pin')
    .values({
      id: makeKeyedId('message_pin', messageId),
      message_id: messageId,
      room_id: roomId,
      workspace_id: workspaceId,
      pinned_by_user_id: userId,
    })
    .execute()
}

export default setPinned
