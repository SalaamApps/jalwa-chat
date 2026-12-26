import type { Actor } from '@jalwa/shared/permissions/Actor'
import reachesWholeWorkspace from '@jalwa/shared/permissions/reachesWholeWorkspace'

/**
 * The rooms of a workspace the actor's role reaches, or null for every room. A role whose reach is shared rooms reaches
 * the rooms they're in, so a manager reads the archive and activity of their own rooms only.
 */
const reachedRoomIds = (actor: Actor, workspaceId: string): string[] | null => {
  if (reachesWholeWorkspace(actor, workspaceId)) return null
  return [...actor.rooms].filter(([, room]) => room.workspaceId === workspaceId).map(([id]) => id)
}

export default reachedRoomIds
