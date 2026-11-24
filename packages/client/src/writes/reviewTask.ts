import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { TodoReviewVerdict } from '@jalwa/shared/todos'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'
import upsert from './_upsert.ts'

type ReviewTask = {
  todo: { id: string; room_id: string; workspace_id: string; sender_user_id: string }
  // Whose answer is reviewed
  personId: string
  userId: string
  verdict: TodoReviewVerdict
}

// Approves someone's answer to a task or sends it back. A later answer outdates the review.
const reviewTask = async (db: Kysely<Database>, { todo, personId, userId, verdict }: ReviewTask) => {
  await db.transaction().execute((trx) =>
    upsert(trx, 'todo_review', makeKeyedId('todo_review', todo.id, personId), {
      todo_id: todo.id,
      room_id: todo.room_id,
      workspace_id: todo.workspace_id,
      thread_user_id: personId,
      todo_sender_id: todo.sender_user_id,
      reviewed_by_user_id: userId,
      verdict,
      reviewed_at: new Date().toISOString(),
    }),
  )
}

export default reviewTask
