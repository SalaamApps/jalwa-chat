export type WorkspaceUnread = { unreadRooms: number; mentioned: boolean }

type UnreadRoom = {
  room_id: string
  workspace_id: string
  muted_until: string | null
  // A read room comes only for a voice note answering the person, which marks the @ but isn't counted
  is_unread: number
  mentioned: number
}

/**
 * Sums unread rooms by workspace, leaving out rooms muted at `now`, as their counts are grey on the room list. Also
 * gives when the next of those mutes runs out, to sum again then, and the ids of the rooms counted, for the app's icon.
 */
const workspaceUnreadOf = (rooms: UnreadRoom[], now: Date) => {
  const byWorkspace = new Map<string, WorkspaceUnread>()
  let nextMuteEnd: Date | null = null
  const roomIds: string[] = []

  for (const room of rooms) {
    const mutedUntil = room.muted_until ? new Date(room.muted_until) : null
    if (mutedUntil && mutedUntil > now) {
      if (!nextMuteEnd || mutedUntil < nextMuteEnd) nextMuteEnd = mutedUntil
      continue
    }
    if (room.is_unread) roomIds.push(room.room_id)
    const unread = byWorkspace.get(room.workspace_id) ?? { unreadRooms: 0, mentioned: false }
    byWorkspace.set(room.workspace_id, {
      unreadRooms: unread.unreadRooms + (room.is_unread ? 1 : 0),
      mentioned: unread.mentioned || room.mentioned === 1,
    })
  }

  return { byWorkspace, nextMuteEnd, roomIds }
}

export default workspaceUnreadOf
