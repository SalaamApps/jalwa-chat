import type { MemberStatus, OrganisationRole, RoleReach, RoomRole, WorkspaceRole } from '@jalwa/shared/roles'
import type { Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// The person's memberships of organisations, as the backend checks permissions with
export const selectOrganisationMemberships = (db: Kysely<Database>, { userId }: { userId: string }) =>
  db
    .selectFrom('organisation_member')
    .select(['id', 'organisation_id', 'role', 'status', 'managed', 'organisation_read_only_at'])
    .where('user_id', '=', userId)
    .$narrowType<{ organisation_id: NotNull; role: OrganisationRole; status: MemberStatus }>()

// The person's memberships of workspaces
export const selectWorkspaceMemberships = (db: Kysely<Database>, { userId }: { userId: string }) =>
  db
    .selectFrom('workspace_member')
    .select([
      'id',
      'workspace_id',
      'organisation_id',
      'role',
      'role_actions',
      'role_reach',
      'expires_at',
      'support_enabled',
    ])
    .where('user_id', '=', userId)
    .$narrowType<{
      workspace_id: NotNull
      organisation_id: NotNull
      role: WorkspaceRole
      role_reach: RoleReach | null
    }>()

// The person's memberships of rooms they have not left
export const selectRoomMemberships = (db: Kysely<Database>, { userId }: { userId: string }) =>
  db
    .selectFrom('room_member')
    .select(['room_id', 'workspace_id', 'role'])
    .where('user_id', '=', userId)
    .where('left_at', 'is', null)
    .$narrowType<{ room_id: NotNull; workspace_id: NotNull; role: RoomRole }>()
