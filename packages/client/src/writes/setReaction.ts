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
  const id = makeKeyedId('message_reaction', messageId, userId)
  if (!emoji) {
    await db.deleteFrom('message_reaction').where('id', '=', id).execute()
    return
  }
  await db.transaction().execute((trx) =>
    upsert(trx, 'message_reaction', id, {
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
