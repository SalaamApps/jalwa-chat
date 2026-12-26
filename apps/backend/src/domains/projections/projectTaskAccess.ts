import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import { roomMemberAllows, workspaceRoleActionsOf } from '../../permissions/roomMemberAllows.ts'
import findRoomOpeners from './findRoomOpeners.ts'
import type { ProjectionScope } from './ProjectionScope.ts'

type AccessRow = { id: string; user_id: string; room_id: string }
type AccessTable = 'sync.admin_room' | 'sync.task_sender_room'

/**
 * Recomputes the rows that send task threads by room, within the scope:
 *
 * - admin_room, for each member whose room role reviews tasks, so they read every thread of the room
 * - task_sender_room, for each member who has sent a task in the room and has no admin_room row for it, such as a room
 *   admin since made a member, so they read their tasks' threads while there
 *
 * People who run the workspace get neither while their devices hold every room, since the workspace's bucket carries
 * every thread. Where it limits that, an admin who opened a room gets its admin_room row. Writes only the difference.
 */
const projectTaskAccess = async (trx: Transaction<Database>, scope: ProjectionScope) => {
  if (scope.userIds?.length === 0) return

  const roomIdFilter = 'roomId' in scope ? [scope.roomId] : null
  const members = await trx
    .selectFrom('sync.room_member')
    .select([
      'user_id',
      'room_id',
      'workspace_id',
      'role',
      workspaceRoleActionsOf('sync.room_member').as('workspace_role_actions'),
    ])
    .select((eb) =>
      eb
        .exists(
          eb
            .selectFrom('sync.todo')
            .select('sync.todo.id')
            .whereRef('sync.todo.room_id', '=', 'sync.room_member.room_id')
            .whereRef('sync.todo.sender_user_id', '=', 'sync.room_member.user_id'),
        )
        .as('has_sent_task'),
    )
    .$if(roomIdFilter !== null, (query) => query.where('room_id', 'in', roomIdFilter ?? []))
    .$if('workspaceId' in scope, (query) =>
      query.where('workspace_id', '=', 'workspaceId' in scope ? scope.workspaceId : ''),
    )
    .$if(Boolean(scope.userIds), (query) => query.where('user_id', 'in', scope.userIds ?? []))
    .where('left_at', 'is', null)
    // Admins whose devices hold every room get every thread through the workspace's bucket
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('sync.admin_workspace')
            .select('sync.admin_workspace.id')
            .whereRef('sync.admin_workspace.user_id', '=', 'sync.room_member.user_id')
            .whereRef('sync.admin_workspace.workspace_id', '=', 'sync.room_member.workspace_id')
            .where('sync.admin_workspace.holds_all', '=', true),
        ),
      ),
    )
    .execute()
  const openers = await findRoomOpeners(trx, scope)

  // An admin who opened a room they have not joined reads its task replies too
  const adminRooms = [...members.filter((member) => roomMemberAllows(member, 'todo.review_any')), ...openers]
  const adminRoomKeys = new Set(adminRooms.map((row) => `${row.user_id}:${row.room_id}`))

  await writeDifference(trx, 'sync.admin_room', scope, { desired: adminRooms })
  await writeDifference(trx, 'sync.task_sender_room', scope, {
    // Someone with the room's admin_room row already reads every thread of it, so a second bucket with the same rows
    // would only use up the device's bucket limit
    desired: members.filter(
      (member) => member.has_sent_task && !adminRoomKeys.has(`${member.user_id}:${member.room_id}`),
    ),
  })
}

export default projectTaskAccess

const writeDifference = async (
  trx: Transaction<Database>,
  table: AccessTable,
  scope: ProjectionScope,
  { desired }: { desired: { user_id: string; room_id: string; workspace_id: string }[] },
) => {
  const existing: AccessRow[] = await trx
    .selectFrom(table)
    .select(['id', 'user_id', 'room_id'])
    .$if('roomId' in scope, (query) => query.where('room_id', '=', 'roomId' in scope ? scope.roomId : ''))
    .$if('workspaceId' in scope, (query) =>
      query.where('workspace_id', '=', 'workspaceId' in scope ? scope.workspaceId : ''),
    )
    .$if(Boolean(scope.userIds), (query) => query.where('user_id', 'in', scope.userIds ?? []))
    .execute()

  const getKey = (row: { user_id: string; room_id: string }) => `${row.user_id}:${row.room_id}`
  const desiredKeys = new Set(desired.map(getKey))
  const existingKeys = new Set(existing.map(getKey))

  const staleIds = existing.filter((row) => !desiredKeys.has(getKey(row))).map((row) => row.id)
  if (staleIds.length > 0) await trx.deleteFrom(table).where('id', 'in', staleIds).execute()

  const missing = desired.filter((row) => !existingKeys.has(getKey(row)))
  if (missing.length > 0) {
    await trx
      .insertInto(table)
      .values(missing.map((row) => ({ user_id: row.user_id, room_id: row.room_id, workspace_id: row.workspace_id })))
      .onConflict((conflict) => conflict.columns(['user_id', 'room_id', 'workspace_id']).doNothing())
      .execute()
  }
}
