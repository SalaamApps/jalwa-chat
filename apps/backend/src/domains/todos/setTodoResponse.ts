import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import { sql, type Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import InvalidIdError from '../../errors/InvalidIdError.ts'
import TodoClosedError from '../../errors/TodoClosedError.ts'
import assertCan from '../../permissions/assertCan.ts'
import capClientTime from '../messages/capClientTime.ts'
import findThreadOfTodo from './findThreadOfTodo.ts'
import findTodoOrFail from './findTodoOrFail.ts'
import isMainAccountOf from './isMainAccountOf.ts'

type SetTodoResponse = {
  id: string
  todoId: string
  threadUserId: string
  submittedAt: Date
}

/**
 * Marks a task done for someone it asks. They may, and so may their main account. Its id is keyed by the task and the
 * person, so two devices that mark it done offline write one row, and the later time wins. Only while the task is open.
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
  const actsForThem =
    actor.userId === threadUserId ||
    (await isMainAccountOf(trx, actor.userId, { linkedUserId: threadUserId, workspaceId: todo.workspace_id }))
  if (!actsForThem) {
    throw new ForbiddenError()
  }
  if (todo.closed_at) throw new TodoClosedError()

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
