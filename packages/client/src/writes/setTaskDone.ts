import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'
import upsert from './_upsert.ts'

type SetTaskDone = {
  todo: { id: string; room_id: string; workspace_id: string; sender_user_id: string }
  // Whose answer it is: the person, or an account they look after
  personId: string
  userId: string
  isDone: boolean
}

/**
 * Marks a task done or not done for someone. A hand-in task is handed in by a reply in its thread, which the backend
 * records, so use this only where answerActionOf says to mark it.
 */
const setTaskDone = async (db: Kysely<Database>, { todo, personId, userId, isDone }: SetTaskDone) => {
  if (!isDone) {
    // By what the row is rather than its id, so a row with any id goes
    await db.deleteFrom('todo_response').where('todo_id', '=', todo.id).where('thread_user_id', '=', personId).execute()
    return
  }
  await db.transaction().execute((trx) =>
    upsert(trx, 'todo_response', makeKeyedId('todo_response', todo.id, personId), {
      todo_id: todo.id,
      room_id: todo.room_id,
      workspace_id: todo.workspace_id,
      thread_user_id: personId,
      todo_sender_id: todo.sender_user_id,
      responded_by_user_id: userId,
      submitted_at: new Date().toISOString(),
    }),
  )
}

export default setTaskDone
