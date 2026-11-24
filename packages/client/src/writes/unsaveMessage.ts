import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

const unsaveMessage = async (db: Kysely<Database>, { messageId, userId }: { messageId: string; userId: string }) => {
  // By what the row is rather than its id, so a row with any id goes
  await db.deleteFrom('saved_message').where('user_id', '=', userId).where('message_id', '=', messageId).execute()
}

export default unsaveMessage
