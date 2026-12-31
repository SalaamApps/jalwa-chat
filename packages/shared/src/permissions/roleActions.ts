import { BuiltInRole, OrganisationRole, RoleReach, RoomRole } from '../roles.ts'
import type { Action } from './actions.ts'

// What each role may do. Organisation and room roles are fixed. Workspace roles are rows of app.role, which each
// organisation's owners may change; these are what its built-in roles start with.

export const ORGANISATION_ROLE_ACTIONS = {
  [OrganisationRole.owner]: [
    'organisation.edit',
    'organisation.manage_owners',
    'workspace.create',
    'workspace.manage',
    'member.suspend',
    'label.manage_organisation',
    'role.manage',
    'message.delete_own',
    'blocked_word.manage',
    'file.upload',
  ],
  [OrganisationRole.member]: ['message.delete_own', 'file.upload'],
} as const satisfies Record<OrganisationRole, readonly Action[]>

// A workspace role's room actions apply to every room in the workspace when it reads every room, and otherwise to the
// rooms the person is in
export const BUILT_IN_ROLE_ACTIONS = {
  [BuiltInRole.admin]: [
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
    'message.view_info_any',
    'poll.close_any',
    'todo.create',
    'todo.respond',
    'todo.review_any',
  ],
  // Runs the rooms they're in as a room admin does, and makes rooms with the people they can see. Their reach keeps
  // the people list and the archive to those people and rooms.
  [BuiltInRole.manager]: [
    'room.create',
    'member.list',
    'support.open',
    'archive.read',
    'room.edit',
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
    'message.view_info_any',
    'poll.close_any',
    'todo.create',
    'todo.respond',
    'todo.review_any',
  ],
  [BuiltInRole.member]: ['support.open'],
} as const satisfies Record<BuiltInRole, readonly Action[]>

// What each organisation's built-in roles are called and reach to start with, beside their actions above
export const BUILT_IN_ROLE_DEFAULTS = {
  [BuiltInRole.admin]: { name: 'Admin', reach: RoleReach.workspace },
  [BuiltInRole.manager]: { name: 'Manager', reach: RoleReach.sharedRooms },
  [BuiltInRole.member]: { name: 'Standard user', reach: RoleReach.workspace },
} as const satisfies Record<BuiltInRole, { name: string; reach: RoleReach }>

// Owners are admins of every workspace, with everything the admin role starts with, whatever it has been changed to.
// These are also every action a role may hold, so owners can give any role.
export const OWNER_WORKSPACE_ACTIONS: readonly Action[] = BUILT_IN_ROLE_ACTIONS[BuiltInRole.admin]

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
    'message.view_info_any',
    'poll.close_any',
    'todo.create',
    'todo.respond',
    'todo.review_any',
  ],
  [RoomRole.member]: ['room.leave', 'room.read', 'message.post', 'message.react', 'todo.respond'],
} as const satisfies Record<RoomRole, readonly Action[]>
