import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import findAskedMembers from '../projections/findAskedMembers.ts'
import type { ProjectionScope } from '../projections/ProjectionScope.ts'

/**
 * Recomputes who each open task asks, within the scope, by findAskedMembers' rules. A closed task keeps who it asked.
 */
const projectTodoRecipients = async (trx: Transaction<Database>, scope: ProjectionScope & { todoIds?: string[] }) => {
  if (scope.userIds?.length === 0) return

  const todos = await trx
    .selectFrom('sync.todo')
    .selectAll()
    .where('closed_at', 'is', null)
    .$if('roomId' in scope, (query) => query.where('room_id', '=', 'roomId' in scope ? scope.roomId : ''))
    .$if('workspaceId' in scope, (query) =>
      query.where('workspace_id', '=', 'workspaceId' in scope ? scope.workspaceId : ''),
    )
    .$if(Boolean(scope.todoIds), (query) => query.where('id', 'in', scope.todoIds ?? []))
    .execute()
  if (todos.length === 0) return

  const [askedByTodoId, existing] = await Promise.all([
    findAskedMembers(trx, todos, scope.userIds),
    trx
      .selectFrom('sync.todo_recipient')
      .select(['id', 'todo_id', 'user_id'])
      .where(
        'todo_id',
        'in',
        todos.map((todo) => todo.id),
      )
      .$if(Boolean(scope.userIds), (query) => query.where('user_id', 'in', scope.userIds ?? []))
      .execute(),
  ])

  const desired = todos.flatMap((todo) =>
    (askedByTodoId.get(todo.id) ?? []).map((userId) => ({
      todo_id: todo.id,
      room_id: todo.room_id,
      workspace_id: todo.workspace_id,
      room_period_id: todo.room_period_id,
      week: todo.week,
      user_id: userId,
    })),
  )

  const getKey = (row: { todo_id: string; user_id: string }) => `${row.todo_id}:${row.user_id}`
  const desiredKeys = new Set(desired.map(getKey))
  const existingKeys = new Set(existing.map(getKey))

  const staleIds = existing.filter((row) => !desiredKeys.has(getKey(row))).map((row) => row.id)
  if (staleIds.length > 0) await trx.deleteFrom('sync.todo_recipient').where('id', 'in', staleIds).execute()

  const missing = desired.filter((row) => !existingKeys.has(getKey(row)))
  if (missing.length > 0) {
    await trx
      .insertInto('sync.todo_recipient')
      .values(missing)
      .onConflict((conflict) => conflict.columns(['todo_id', 'user_id']).doNothing())
      .execute()
  }
}

export default projectTodoRecipients
