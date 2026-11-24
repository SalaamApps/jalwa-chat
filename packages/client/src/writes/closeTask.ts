import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

// Closes a task, after which nobody answers it
const closeTask = async (db: Kysely<Database>, todoId: string) => {
  await db.updateTable('todo').set({ closed_at: new Date().toISOString() }).where('id', '=', todoId).execute()
}

export default closeTask
