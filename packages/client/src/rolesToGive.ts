import type { Actor } from '@jalwa/shared/permissions/Actor'
import mayGiveRole from '@jalwa/shared/permissions/mayGiveRole'
import reachesFurther from '@jalwa/shared/permissions/reachesFurther'
import { BUILT_IN_ROLE_ACTIONS, BUILT_IN_ROLE_DEFAULTS } from '@jalwa/shared/permissions/roleActions'
import { BuiltInRole } from '@jalwa/shared/roles'

import { canRunWorkspace, type Role, type WorkspaceMember } from './workspaceMembers.ts'

// What each built-in role starts with, in a line
const BUILT_IN_DESCRIPTIONS: Record<BuiltInRole, string> = {
  [BuiltInRole.admin]: 'Reads every room, and adds and removes people.',
  [BuiltInRole.manager]: 'Runs the rooms they’re in, and sees only the people in them.',
  [BuiltInRole.member]: 'Uses the rooms they’re in.',
}

const isBuiltIn = (builtIn: string | null): builtIn is BuiltInRole =>
  Object.values<string | null>(BuiltInRole).includes(builtIn)

// A built-in role's line while it still allows what it starts with. The organisation's own roles, and built-ins its
// owners changed, go without.
export const roleDescriptionOf = (role: Role): string | null => {
  if (!isBuiltIn(role.built_in)) return null
  const defaults: readonly string[] = BUILT_IN_ROLE_ACTIONS[role.built_in]
  const isUnchanged =
    role.reach === BUILT_IN_ROLE_DEFAULTS[role.built_in].reach &&
    role.actions.length === defaults.length &&
    defaults.every((action) => role.actions.includes(action))
  return isUnchanged ? BUILT_IN_DESCRIPTIONS[role.built_in] : null
}

// The roles the actor may give a newcomer, such as in an invite
export const givableRolesOf = (actor: Actor, workspaceId: string, roles: Role[]) =>
  roles.filter((role) => mayGiveRole(actor, workspaceId, role))

/**
 * The roles to offer for someone: those the actor may give, as their own role holds all they allow, and the one they
 * have. A linked or suspended account can't take one that reads every room. Nothing when the actor may not change
 * their role at all.
 */
export const rolesToGiveOf = (
  actor: Actor,
  workspaceId: string,
  roles: Role[],
  member: WorkspaceMember,
): { role: Role; isCurrent: boolean; isDisabled: boolean }[] => {
  const current = roles.find((role) => role.id === member.role_id)
  if (!current || !mayGiveRole(actor, workspaceId, current)) return []
  return roles
    .filter((role) => role.id === current.id || mayGiveRole(actor, workspaceId, role))
    .map((role) => ({
      role,
      isCurrent: role.id === current.id,
      isDisabled: role.actions.includes('room.read_all') && !canRunWorkspace(member),
    }))
}

// A managed account gets a new password when its new role allows anything its old one didn't, or reaches further
export const changesPasswordOf = (member: WorkspaceMember, role: Role) =>
  member.managed &&
  ((member.role_reach !== undefined && reachesFurther(role, { reach: member.role_reach })) ||
    role.actions.some((action) => !(member.role_actions ?? []).includes(action)))
