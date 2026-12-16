import { OrganisationRole, RoomRole, WorkspaceRole } from '../roles.ts'
import type { Action } from './actions.ts'

// What each role may do. Custom roles would replace these constants with rows, without touching any caller.

export const ORGANISATION_ROLE_ACTIONS = {
  [OrganisationRole.owner]: [
    'organisation.edit',
    'organisation.manage_owners',
    'workspace.create',
    'workspace.manage',
    'member.suspend',
    'label.manage_organisation',
    'message.delete_own',
    'blocked_word.manage',
    'file.upload',
  ],
  [OrganisationRole.member]: ['message.delete_own', 'file.upload'],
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
    'member.set_role',
    'label.manage',
    'support.open',
    'archive.read',
    'room.list',
    'activity.read',
    'room.read_all',
    'room.edit',
    'room.delete',
    'room.label',
    'room.add_member',
    'room.remove_member',
    'room.set_admin',
    'room.read',
    'message.post',
    'message.post_in_broadcast',
    'message.mention_all',
    'message.delete_any',
    'message.react',
    'message.pin',
    'poll.close_any',
    'todo.create',
    'todo.respond',
    'todo.review_any',
  ],
  [WorkspaceRole.member]: ['support.open'],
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
    'room.read',
    'message.post',
    'message.post_in_broadcast',
    'message.mention_all',
    'message.delete_any',
    'message.react',
    'message.pin',
    'poll.close_any',
    'todo.create',
    'todo.respond',
    'todo.review_any',
  ],
  [RoomRole.member]: ['room.leave', 'room.read', 'message.post', 'message.react', 'todo.respond'],
} as const satisfies Record<RoomRole, readonly Action[]>
