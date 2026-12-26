import { OWNER_WORKSPACE_ACTIONS } from '@jalwa/shared/permissions/roleActions'
import { RoleReach, WorkspaceRole } from '@jalwa/shared/roles'
import { sql, type Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

type ProjectWorkspaceRoles = {
  organisationId: string
  // Leave out for every workspace of the organisation
  workspaceId?: string
  // Leave out for everyone
  userIds?: string[]
  // Only those with this role
  roleId?: string
}

/**
 * Copies each membership's role onto it: what the role allows, its reach, and the role column app versions from before
 * roles were rows read, admin when the role reads every room. An owner's membership allows everything an admin starts
 * with, whatever their role says, as owners run every workspace. Writes only rows that change, since every write is
 * downloaded again. Call it after changing a membership's role or ownership, before projecting what they read.
 */
const projectWorkspaceRoles = async (
  trx: Transaction<Database>,
  { organisationId, workspaceId, userIds, roleId }: ProjectWorkspaceRoles,
) => {
  if (userIds?.length === 0) return

  const actions = sql`CASE WHEN member.via_ownership THEN ${JSON.stringify(OWNER_WORKSPACE_ACTIONS)}::jsonb ELSE to_jsonb(role.actions) END`
  const reach = sql`CASE WHEN member.via_ownership THEN ${RoleReach.workspace} ELSE role.reach END`
  const legacyRole = sql`CASE WHEN member.via_ownership OR 'room.read_all' = ANY(role.actions) THEN ${WorkspaceRole.admin} ELSE ${WorkspaceRole.member} END::app.workspace_role`

  await trx
    .updateTable('sync.workspace_member as member')
    .from('app.role as role')
    .set({
      role_actions: sql<string>`${actions}`,
      role_reach: sql<RoleReach>`${reach}`,
      role: sql<WorkspaceRole>`${legacyRole}`,
      updated_at: new Date(),
    })
    .whereRef('role.id', '=', 'member.role_id')
    .where('member.organisation_id', '=', organisationId)
    .$if(workspaceId !== undefined, (query) => query.where('member.workspace_id', '=', workspaceId ?? ''))
    .$if(userIds !== undefined, (query) => query.where('member.user_id', 'in', userIds ?? []))
    .$if(roleId !== undefined, (query) => query.where('member.role_id', '=', roleId ?? ''))
    .where(
      sql<boolean>`(member.role_actions, member.role_reach, member.role) IS DISTINCT FROM (${actions}, ${reach}, ${legacyRole})`,
    )
    .execute()
}

export default projectWorkspaceRoles
