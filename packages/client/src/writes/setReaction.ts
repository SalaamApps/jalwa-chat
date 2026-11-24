import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'
import upsert from './_upsert.ts'

type SetReaction = {
  messageId: string
  roomId: string
  workspaceId: string
  userId: string
  // Null takes the person's reaction away
  emoji: string | null
}

// Sets the person's one reaction to a message, replacing any other, or takes it away
const setReaction = async (db: Kysely<Database>, { messageId, roomId, workspaceId, userId, emoji }: SetReaction) => {
  if (!emoji) {
    // By what the row is rather than its id, so a row with any id goes
    await db.deleteFrom('message_reaction').where('message_id', '=', messageId).where('user_id', '=', userId).execute()
    return
  }
  await db.transaction().execute((trx) =>
    upsert(trx, 'message_reaction', makeKeyedId('message_reaction', messageId, userId), {
      message_id: messageId,
      room_id: roomId,
      workspace_id: workspaceId,
      user_id: userId,
      emoji,
      reacted_at: new Date().toISOString(),
    }),
  )
}

export default setReaction
