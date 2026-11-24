import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

// Soft-deletes a message, as the backend keeps it for its thread and moderation
const deleteMessage = async (db: Kysely<Database>, messageId: string) => {
  await db.updateTable('message').set({ deleted_at: new Date().toISOString() }).where('id', '=', messageId).execute()
}

export default deleteMessage
