import { getRoomRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import { sql, type Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import type { ProjectionScope } from './ProjectionScope.ts'

/**
 * Marks which member rows, within the scope, are hidden from their room's members: in a room that hides them,
 * everyone but the room's admins and the people who run the workspace. Keep in step with sees_members in
 * projectRoomReaders. A row that changes moves to the room's current period, where people
 * added from when they joined read the member list. Writes only the difference.
 */
const projectMemberVisibility = async (trx: Transaction<Database>, scope: ProjectionScope) => {
  if (scope.userIds?.length === 0) return
  // Those who may add members see them, as the apps decide from the same action
  const managerRoles = getRoomRolesAllowing('room.add_member')
  const isHidden = sql<boolean>`room.members_hidden AND member.role <> ALL(${managerRoles}) AND NOT member.runs_workspace`

  await trx
    .updateTable('sync.room_member as member')
    .from('app.room as room')
    .set({ hidden_from_members: isHidden, room_period_id: sql<string>`room.current_period_id` })
    .whereRef('room.id', '=', 'member.room_id')
    .where((eb) =>
      'roomId' in scope ? eb('member.room_id', '=', scope.roomId) : eb('member.workspace_id', '=', scope.workspaceId),
    )
    .$if(Boolean(scope.userIds), (query) => query.where('member.user_id', 'in', scope.userIds ?? []))
    .where(sql<boolean>`member.hidden_from_members IS DISTINCT FROM (${isHidden})`)
    .execute()
}

export default projectMemberVisibility
