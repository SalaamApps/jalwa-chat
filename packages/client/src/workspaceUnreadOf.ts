export type WorkspaceUnread = { unreadRooms: number; mentioned: boolean }

type UnreadRoom = { workspace_id: string; muted_until: string | null; mentioned: number }

/**
 * Sums unread rooms by workspace, leaving out rooms muted at `now`, as their counts are grey on the room list. Also
 * gives when the next of those mutes runs out, to sum again then.
 */
const workspaceUnreadOf = (rooms: UnreadRoom[], now: Date) => {
  const byWorkspace = new Map<string, WorkspaceUnread>()
  let nextMuteEnd: Date | null = null

  for (const room of rooms) {
    const mutedUntil = room.muted_until ? new Date(room.muted_until) : null
    if (mutedUntil && mutedUntil > now) {
      if (!nextMuteEnd || mutedUntil < nextMuteEnd) nextMuteEnd = mutedUntil
      continue
    }
    const unread = byWorkspace.get(room.workspace_id) ?? { unreadRooms: 0, mentioned: false }
    byWorkspace.set(room.workspace_id, {
      unreadRooms: unread.unreadRooms + 1,
      mentioned: unread.mentioned || room.mentioned === 1,
    })
  }

  return { byWorkspace, nextMuteEnd }
}

export default workspaceUnreadOf
