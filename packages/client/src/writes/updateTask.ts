import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

type UpdateTaskPayload = { dueAt?: string | null; isClosed?: true }

// Moves a task's due time, or closes it, after which nobody answers it
const updateTask = async (db: Kysely<Database>, todoId: string, { dueAt, isClosed }: UpdateTaskPayload) => {
  await db
    .updateTable('todo')
    .set({
      ...(dueAt !== undefined && { due_at: dueAt }),
      ...(isClosed && { closed_at: new Date().toISOString() }),
    })
    .where('id', '=', todoId)
    .execute()
}

export default updateTask
