import { getRoomRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import { RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import type { ProjectionScope } from '../projections/ProjectionScope.ts'

// Someone in a room only for these reasons is there for someone else, so a task for everyone does not ask them
const SOURCES_THAT_ASK_NOBODY: ReadonlySet<RoomMemberSource> = new Set([
  RoomMemberSource.linked,
  RoomMemberSource.posted,
])

/**
 * Recomputes who each open task asks, within the scope. A task asks only current members who can read its message,
 * so someone added from when they joined is never asked by an earlier task. One for everyone asks the room's members
 * who do not run it, leaving out anyone there only through a linked account or by posting. One that names people asks
 * those of them in the room. The sender is never asked. A closed task keeps who it asked.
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

  const roomIds = [...new Set(todos.map((todo) => todo.room_id))]
  const [members, sources, readers, periods, existing] = await Promise.all([
    trx
      .selectFrom('sync.room_member')
      .select(['user_id', 'room_id', 'role', 'runs_workspace'])
      .where('room_id', 'in', roomIds)
      .where('left_at', 'is', null)
      .$if(Boolean(scope.userIds), (query) => query.where('user_id', 'in', scope.userIds ?? []))
      .execute(),
    trx
      .selectFrom('app.room_member_source')
      .select(['user_id', 'room_id', 'source'])
      .where('room_id', 'in', roomIds)
      .$if(Boolean(scope.userIds), (query) => query.where('user_id', 'in', scope.userIds ?? []))
      .execute(),
    trx
      .selectFrom('sync.room_reader')
      .select(['user_id', 'room_id'])
      .where('room_id', 'in', roomIds)
      .$if(Boolean(scope.userIds), (query) => query.where('user_id', 'in', scope.userIds ?? []))
      .execute(),
    trx
      .selectFrom('sync.member_period')
      .select(['user_id', 'room_period_id'])
      .where('room_id', 'in', roomIds)
      .$if(Boolean(scope.userIds), (query) => query.where('user_id', 'in', scope.userIds ?? []))
      .execute(),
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

  const membersByRoomId = Map.groupBy(members, (member) => member.room_id)
  const askingSourceKeys = new Set(
    sources
      .filter((source) => !SOURCES_THAT_ASK_NOBODY.has(source.source))
      .map((source) => `${source.user_id}:${source.room_id}`),
  )
  const readerKeys = new Set(readers.map((reader) => `${reader.user_id}:${reader.room_id}`))
  const periodKeys = new Set(periods.map((period) => `${period.user_id}:${period.room_period_id}`))
  const reviewerRoles = getRoomRolesAllowing('todo.review_any')

  const desired = todos.flatMap((todo) =>
    (membersByRoomId.get(todo.room_id) ?? [])
      .filter((member) => {
        if (member.user_id === todo.sender_user_id) return false

        const canReadTask =
          member.runs_workspace ||
          readerKeys.has(`${member.user_id}:${todo.room_id}`) ||
          (todo.room_period_id !== null && periodKeys.has(`${member.user_id}:${todo.room_period_id}`))
        if (!canReadTask) return false

        if (todo.chosen_user_ids) return todo.chosen_user_ids.includes(member.user_id)
        return (
          !member.runs_workspace &&
          !reviewerRoles.includes(member.role) &&
          askingSourceKeys.has(`${member.user_id}:${todo.room_id}`)
        )
      })
      .map((member) => ({
        todo_id: todo.id,
        room_id: todo.room_id,
        workspace_id: todo.workspace_id,
        room_period_id: todo.room_period_id,
        week: todo.week,
        user_id: member.user_id,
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
