import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import TodoClosedError from '../../errors/TodoClosedError.ts'
import assertCan from '../../permissions/assertCan.ts'
import findTodoOrFail from './findTodoOrFail.ts'
import isMainAccountOf from './isMainAccountOf.ts'

/**
 * Takes back marking a task done, while it is open. The person or their main account may. Taking back one that is not there
 * changes nothing.
 */
const removeTodoResponse = async (
  trx: Transaction<Database>,
  actor: Actor,
  { id }: { id: string },
  options: CanOptions = {},
) => {
  const response = await trx.selectFrom('sync.todo_response').selectAll().where('id', '=', id).executeTakeFirst()
  if (!response) return

  const { todo, target } = await findTodoOrFail(trx, actor, response.todo_id)
  assertCan(actor, 'todo.respond', target, options)
  const actsForThem =
    actor.userId === response.thread_user_id ||
    (await isMainAccountOf(trx, actor.userId, {
      linkedUserId: response.thread_user_id,
      workspaceId: todo.workspace_id,
    }))
  if (!actsForThem) throw new ForbiddenError()
  if (todo.closed_at) throw new TodoClosedError()

  await trx.deleteFrom('sync.todo_response').where('id', '=', id).execute()
}

export default removeTodoResponse
