import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

// Done keeps the message saved and stops its reminder. Undoing sets the reminder again.
const setSavedMessageDone = async (db: Kysely<Database>, savedId: string, isDone: boolean) => {
  await db
    .updateTable('saved_message')
    .set({ completed_at: isDone ? new Date().toISOString() : null })
    .where('id', '=', savedId)
    .execute()
}

export default setSavedMessageDone
