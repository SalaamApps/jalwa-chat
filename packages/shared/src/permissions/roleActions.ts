import { OrganisationRole, RoomRole, WorkspaceRole } from '../roles.ts'
import type { Action } from './actions.ts'

// What each role may do. Custom roles would replace these constants with rows, without touching any caller.

export const ORGANISATION_ROLE_ACTIONS = {
  [OrganisationRole.owner]: ['organisation.edit', 'organisation.manage_owners', 'workspace.create', 'member.suspend'],
  [OrganisationRole.member]: [],
} as const satisfies Record<OrganisationRole, readonly Action[]>

// A workspace role's room actions apply to every room in the workspace
export const WORKSPACE_ROLE_ACTIONS = {
  [WorkspaceRole.admin]: [
    'workspace.edit',
    'room.create',
    'member.list',
    'member.invite',
    'member.manage_accounts',
    'member.link',
    'member.remove',
    'label.manage',
    'room.read_all',
    'room.edit',
    'room.label',
    'room.add_member',
    'room.remove_member',
    'room.set_admin',
  ],
  [WorkspaceRole.member]: [],
} as const satisfies Record<WorkspaceRole, readonly Action[]>

// A room role's actions apply to that room only
export const ROOM_ROLE_ACTIONS = {
  [RoomRole.admin]: [
    'room.edit',
    'room.label',
    'room.add_member',
    'room.remove_member',
    'room.set_admin',
    'room.leave',
  ],
  [RoomRole.member]: ['room.leave'],
} as const satisfies Record<RoomRole, readonly Action[]>
