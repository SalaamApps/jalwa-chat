import groupRoomsByLabel from '@jalwa/client/groupRoomsByLabel'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import { RoomSort } from '@jalwa/shared/preferences'
import { RoomKind } from '@jalwa/shared/rooms'

export type RoomFilter = 'all' | 'unread' | 'mentions' | `label:${string}`

type Room = {
  room_id: string
  kind: RoomKind
  name: string
  joined: number
  label_ids: string | null
  pinned: number | null
  hidden: number | null
  marked_unread: number | null
  unread: number
  mentioned: number
}

export type RoomListItem<R extends Room> =
  | { type: 'header'; key: string; title: string; groupKey: string; unread: number; isCollapsed: boolean }
  | { type: 'room'; key: string; room: R }

type Options = {
  filter: RoomFilter
  // The labels the list is grouped by, in order; empty for no grouping
  groupLabels: { id: string; name: string }[]
  collapsed: ReadonlySet<string>
  showHidden: boolean
  sort: RoomSort
}

export const hasUnread = (room: Room) => room.unread > 0 || Boolean(room.marked_unread)

const matches = (room: Room, filter: RoomFilter) => {
  if (filter === 'unread') return hasUnread(room)
  if (filter === 'mentions') return Boolean(room.mentioned) && room.unread > 0
  if (filter.startsWith('label:')) {
    return parseJsonColumn<string[]>(room.label_ids, []).includes(filter.slice('label:'.length))
  }
  return true
}

const byName = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })

/**
 * The room list's rows, in the order the rooms come (pinned first, then the most recent), or A to Z by name with
 * pinned rooms still first. With no filter,
 * in sections: pinned, one per grouping label, other rooms, support, and rooms not joined, each folded by its key. A
 * filter gives one flat list instead.
 */
const roomListItemsOf = <R extends Room>(rooms: R[], { filter, groupLabels, collapsed, showHidden, sort }: Options) => {
  const shown = rooms.filter((room) => showHidden || !room.hidden)
  if (sort === RoomSort.name) {
    shown.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || byName.compare(a.name, b.name))
  }
  // What each chip would show, muted rooms included, so a chip's number matches its list
  const counts = {
    unread: shown.filter((room) => matches(room, 'unread')).length,
    mentions: shown.filter((room) => matches(room, 'mentions')).length,
    hidden: rooms.filter((room) => room.hidden).length,
  }

  if (filter !== 'all') {
    const found = shown.filter((room) => matches(room, filter))
    return { items: found.map((room): RoomListItem<R> => ({ type: 'room', key: room.room_id, room })), counts }
  }

  const joined = shown.filter((room) => room.joined && room.kind !== RoomKind.support)
  const pinned = joined.filter((room) => room.pinned)
  const { groups, ungrouped } = groupRoomsByLabel(
    joined.filter((room) => !room.pinned),
    groupLabels,
  )
  const sections = [
    { key: 'pinned', title: 'Pinned', rooms: pinned },
    ...groups.map((group) => ({ key: group.label.id, title: group.label.name, rooms: group.rooms })),
    { key: 'other', title: groups.length > 0 || pinned.length > 0 ? 'Other rooms' : 'Rooms', rooms: ungrouped },
    { key: 'support', title: 'Support', rooms: shown.filter((room) => room.joined && room.kind === RoomKind.support) },
    { key: 'not-joined', title: 'Rooms you have not joined', rooms: shown.filter((room) => !room.joined) },
  ]

  const items = sections
    .filter((section) => section.rooms.length > 0)
    .flatMap((section): RoomListItem<R>[] => {
      const isCollapsed = collapsed.has(section.key)
      return [
        {
          type: 'header',
          key: `header-${section.key}`,
          title: section.title,
          groupKey: section.key,
          unread: section.rooms.filter(hasUnread).length,
          isCollapsed,
        },
        // A room with two of the grouping labels shows in both sections, so its key names the section too
        ...(isCollapsed
          ? []
          : section.rooms.map((room): RoomListItem<R> => ({
              type: 'room',
              key: `${section.key}:${room.room_id}`,
              room,
            }))),
      ]
    })

  return { items, counts }
}

export default roomListItemsOf
