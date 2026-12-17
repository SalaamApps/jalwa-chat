import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'
import upsert from './_upsert.ts'

type SaveMessage = {
  messageId: string
  roomId: string
  userId: string
  remindAt: string | null
  // Undoing an unsave puts back when it was first saved, so it goes back to its place in the list, and whether its
  // reminder was done
  savedAt?: string
  completedAt?: string | null
}

// Saves a message for the person, with a reminder or none. Saving again sets the reminder anew.
const saveMessage = async (
  db: Kysely<Database>,
  { messageId, roomId, userId, remindAt, savedAt, completedAt = null }: SaveMessage,
) => {
  await db.transaction().execute((trx) =>
    upsert(trx, 'saved_message', makeKeyedId('saved_message', userId, messageId), {
      user_id: userId,
      message_id: messageId,
      room_id: roomId,
      remind_at: remindAt,
      // Setting a reminder again undoes done, as the backend does for a new time
      completed_at: completedAt,
      saved_at: savedAt ?? new Date().toISOString(),
    }),
  )
}

export default saveMessage
