import type { Actor } from '@jalwa/shared/permissions/Actor'
import canReadPeriod from '@jalwa/shared/permissions/canReadPeriod'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import ParentMissingError from '../../errors/ParentMissingError.ts'

/**
 * Reads a task and its room's ids, holding the task's row so a response, a review and closing the task happen one at a
 * time. A task gone with its message, or in a history period the actor cannot read, is missing.
 */
const findTodoOrFail = async (trx: Transaction<Database>, actor: Actor, todoId: string) => {
  const todo = await trx.selectFrom('sync.todo').selectAll().where('id', '=', todoId).forUpdate().executeTakeFirst()
  if (!todo) throw new ParentMissingError()
  if (!canReadPeriod(actor, todo.room_id, todo.room_period_id)) throw new ParentMissingError()

  const room = await trx
    .selectFrom('app.room')
    .select('organisation_id')
    .where('id', '=', todo.room_id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!room) throw new ParentMissingError()

  return {
    todo,
    target: {
      type: 'room' as const,
      organisationId: room.organisation_id,
      workspaceId: todo.workspace_id,
      roomId: todo.room_id,
    },
  }
}

export default findTodoOrFail
