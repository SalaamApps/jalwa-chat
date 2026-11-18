import type { Transaction } from 'kysely'

import type { Database, Todo } from '../../database/types.ts'
import InvalidThreadError from '../../errors/InvalidThreadError.ts'
import assertThreadOpen from './assertThreadOpen.ts'

/**
 * Checks that a response or review names someone the task asks, who is still in the room, and returns the keys their
 * private rows carry.
 */
const findThreadOfTodo = async (trx: Transaction<Database>, todo: Todo, threadUserId: string) => {
  const recipient = await trx
    .selectFrom('sync.todo_recipient')
    .select('id')
    .where('todo_id', '=', todo.id)
    .where('user_id', '=', threadUserId)
    .executeTakeFirst()
  if (!recipient) throw new InvalidThreadError()

  await assertThreadOpen(trx, { roomId: todo.room_id, threadUserId })

  return {
    todo_id: todo.id,
    room_id: todo.room_id,
    workspace_id: todo.workspace_id,
    week: todo.week,
    thread_user_id: threadUserId,
    todo_sender_id: todo.sender_user_id,
  }
}

export default findThreadOfTodo
