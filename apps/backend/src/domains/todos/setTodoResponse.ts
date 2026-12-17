import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import { sql, type Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import InvalidIdError from '../../errors/InvalidIdError.ts'
import NotHandedInError from '../../errors/NotHandedInError.ts'
import TodoClosedError from '../../errors/TodoClosedError.ts'
import assertCan from '../../permissions/assertCan.ts'
import capClientTime from '../messages/capClientTime.ts'
import findThreadOfTodo from './findThreadOfTodo.ts'
import findTodoOrFail from './findTodoOrFail.ts'
import actsForPerson from './actsForPerson.ts'

type SetTodoResponse = {
  id: string
  todoId: string
  threadUserId: string
  submittedAt: Date
}

/**
 * Marks a task done for someone it asks. They may, and so may their main account. Its id is keyed by the task and the
 * person, so two devices that mark it done offline write one row, and the later time wins. Only while the task is open.
 * A task that needs handing in is handed in only this way, and only once they, or their main account, have sent something
 * in their thread. The apps write it with the message that sends the work, after it, so a hand-in is one Send.
 */
const setTodoResponse = async (
  trx: Transaction<Database>,
  actor: Actor,
  { id, todoId, threadUserId, submittedAt }: SetTodoResponse,
  options: CanOptions = {},
) => {
  if (id !== makeKeyedId('todo_response', todoId, threadUserId)) throw new InvalidIdError()

  const { todo, target } = await findTodoOrFail(trx, actor, todoId)
  assertCan(actor, 'todo.respond', target, options)
  if (!(await actsForPerson(trx, actor.userId, { userId: threadUserId, workspaceId: todo.workspace_id }))) {
    throw new ForbiddenError()
  }
  if (todo.closed_at) throw new TodoClosedError()
  if (todo.needs_hand_in) {
    const sentWork = await trx
      .selectFrom('sync.message')
      .select('id')
      .where('thread_id', '=', todo.message_id)
      .where('thread_user_id', '=', threadUserId)
      .where((eb) =>
        eb.or([
          eb('author_user_id', '=', threadUserId),
          eb(
            'author_user_id',
            'in',
            eb
              .selectFrom('sync.workspace_member')
              .select('linked_to_user_id')
              .where('user_id', '=', threadUserId)
              .where('workspace_id', '=', todo.workspace_id),
          ),
        ]),
      )
      .where('deleted_at', 'is', null)
      .executeTakeFirst()
    if (!sentWork) throw new NotHandedInError()
  }

  const keys = await findThreadOfTodo(trx, todo, threadUserId)
  const cappedAt = capClientTime(submittedAt, new Date())

  await trx
    .insertInto('sync.todo_response')
    .values({ id, ...keys, responded_by_user_id: actor.userId, submitted_at: cappedAt })
    .onConflict((conflict) =>
      conflict
        .column('id')
        .doUpdateSet({ responded_by_user_id: actor.userId, submitted_at: cappedAt })
        .where(sql.ref('sync.todo_response.submitted_at'), '<', cappedAt),
    )
    .execute()
}

export default setTodoResponse
