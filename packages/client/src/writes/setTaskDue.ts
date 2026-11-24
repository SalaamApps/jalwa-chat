import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

// Moves a task's due time, or takes it away with null
const setTaskDue = async (db: Kysely<Database>, todoId: string, dueAt: string | null) => {
  await db.updateTable('todo').set({ due_at: dueAt }).where('id', '=', todoId).execute()
}

export default setTaskDue
