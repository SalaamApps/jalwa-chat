import { RoleReach } from '../roles.ts'
import type { Actor } from './Actor.ts'

/**
 * Whether the actor's workspace role reaches everyone in the workspace. A role whose reach is shared rooms, such as the
 * manager, reaches only the people they share a room with, and owners, so it can't make a room for everyone.
 */
const reachesWholeWorkspace = (actor: Actor, workspaceId: string): boolean =>
  actor.workspaces.get(workspaceId)?.reach === RoleReach.workspace

export default reachesWholeWorkspace
