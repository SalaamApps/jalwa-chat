import parseJsonColumn from './parseJsonColumn.ts'

/**
 * Sorts rooms into a group for each label, in the labels' order, and the rest. A room with two of the labels shows in
 * both groups.
 *
 * @example
 * const { groups, ungrouped } = groupRoomsByLabel(rooms, useRoomGrouping({ userId, organisationId, workspaceId }))
 */
const groupRoomsByLabel = <Room extends { label_ids: string | null }, Label extends { id: string }>(
  rooms: Room[],
  labels: Label[],
) => {
  const labelIdsOf = new Map(rooms.map((room) => [room, parseJsonColumn<string[]>(room.label_ids, [])]))
  const groups = labels.map((label) => ({
    label,
    rooms: rooms.filter((room) => labelIdsOf.get(room)?.includes(label.id)),
  }))
  const ungrouped = rooms.filter((room) => !groups.some((group) => group.rooms.includes(room)))
  return { groups, ungrouped }
}

export default groupRoomsByLabel
