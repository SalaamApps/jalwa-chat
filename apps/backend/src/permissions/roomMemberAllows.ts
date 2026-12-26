import type { Action } from '@jalwa/shared/permissions/actions'
import { getRoomRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import type { RoomRole } from '@jalwa/shared/roles'
import { type RawBuilder, sql } from 'kysely'

/**
 * What a room member's workspace role allows, to select beside their room_member row. A workspace role's room actions
 * apply in the rooms the person is in, so a manager runs their rooms as a room admin does.
 */
export const workspaceRoleActionsOf = (memberTable: string): RawBuilder<string[] | null> =>
  sql`(
    SELECT workspace_member.role_actions FROM sync.workspace_member workspace_member
    WHERE workspace_member.workspace_id = ${sql.ref(`${memberTable}.workspace_id`)}
      AND workspace_member.user_id = ${sql.ref(`${memberTable}.user_id`)}
  )`

// Whether a room member may take a room action in their room, by their role in it or their workspace role
export const roomMemberAllows = (
  member: { role: RoomRole; workspace_role_actions: string[] | null },
  action: Action,
): boolean =>
  getRoomRolesAllowing(action).includes(member.role) || Boolean(member.workspace_role_actions?.includes(action))

// The same, in a query over sync.room_member
export const roomMemberAllowsSql = (memberTable: string, action: Action): RawBuilder<boolean> =>
  sql`(${sql.ref(`${memberTable}.role`)} = ANY(${getRoomRolesAllowing(action)}) OR coalesce(${workspaceRoleActionsOf(memberTable)} ? ${action}, false))`
