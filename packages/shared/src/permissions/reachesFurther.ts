import { RoleReach } from '../roles.ts'
import type { Action } from './actions.ts'

export type RoleScope = { actions: readonly string[]; reach: RoleReach }

// The actions a role's reach limits to the people it reaches, as in docs/architecture/permissions.md
const REACH_LIMITED_ACTIONS: ReadonlySet<string> = new Set<Action>([
  'member.list',
  'member.manage_accounts',
  'member.link',
  'member.remove',
  'member.set_role',
  'label.manage',
  'room.create',
  'room.add_member',
  'room.list',
  'archive.read',
  'activity.read',
])

/**
 * Whether a role reaches people another doesn't: it reaches the whole workspace, the other doesn't, and it has an
 * action reach limits. A standard user's reach means nothing, as it has none.
 */
const reachesFurther = (role: RoleScope, than: { reach: RoleReach }): boolean =>
  role.reach === RoleReach.workspace &&
  than.reach !== RoleReach.workspace &&
  role.actions.some((action) => REACH_LIMITED_ACTIONS.has(action))

export default reachesFurther
