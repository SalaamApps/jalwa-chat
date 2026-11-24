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
 * Marks a task done or not done for someone: ticks or unticks it, or hands in or takes back a hand-in. The backend
 * refuses a hand-in until they have sent something in their thread (`not_handed_in`).
 */
const setTaskDone = async (db: Kysely<Database>, { todo, personId, userId, isDone }: SetTaskDone) => {
  const id = makeKeyedId('todo_response', todo.id, personId)
  if (!isDone) {
    await db.deleteFrom('todo_response').where('id', '=', id).execute()
    return
  }
  await db.transaction().execute((trx) =>
    upsert(trx, 'todo_response', id, {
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
