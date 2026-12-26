import type { Actor } from './Actor.ts'
import reachesFurther, { type RoleScope } from './reachesFurther.ts'

/**
 * Whether the actor's own role in the workspace holds everything a role allows, so they may give it to someone or take
 * it away. Nobody gives more than they hold, nor takes away more: a manager can't make an admin, nor demote one. A role
 * that reaches people the actor's doesn't takes one that reaches them too.
 */
const mayGiveRole = (actor: Actor, workspaceId: string, role: RoleScope): boolean => {
  const own = actor.workspaces.get(workspaceId)
  if (!own) return false
  const ownActions: ReadonlySet<string> = own.actions
  return !reachesFurther(role, own) && role.actions.every((action) => ownActions.has(action))
}

export default mayGiveRole
