import type { FileSearchRow } from '@jalwa/client/fileSearch'
import { KINDS_BY_HAS, type MessageSearchRow } from '@jalwa/client/messageSearch'
import type { RoomListRow } from '@jalwa/client/queries/selectRoomList'

import { HAS_LABELS, type SearchFilters } from './searchFilters.ts'

export type SearchKind = 'rooms' | 'people' | 'tasks' | 'messages' | 'files'

export type SearchResults = {
  rooms: RoomListRow[]
  people: { userId: string; name: string }[]
  tasks: MessageSearchRow[]
  messages: MessageSearchRow[]
  files: FileSearchRow[]
}

export type SearchItem =
  // A count to show beside its name, and whether there are more than it shows
  | { type: 'header'; key: string; kind: SearchKind; title: string; count: string; hasMore: boolean }
  | { type: 'room'; key: string; room: RoomListRow }
  | { type: 'person'; key: string; userId: string; name: string }
  | { type: 'message'; key: string; message: MessageSearchRow }
  | { type: 'photos'; key: string; files: FileSearchRow[] }
  | { type: 'file'; key: string; file: FileSearchRow }

export const KIND_LABELS: Record<SearchKind, string> = {
  rooms: 'Rooms',
  people: 'People',
  tasks: 'Tasks',
  messages: 'Messages',
  files: 'Files',
}

const isMedia = (file: FileSearchRow) => Boolean(KINDS_BY_HAS.photos?.includes(file.kind))

const KINDS = Object.keys(KIND_LABELS) as SearchKind[]
const SHOWN_IN_ALL = 3
export const PHOTO_COLUMNS = 3

/** The kinds in order, with the one the search was opened from first, such as tasks from the Tasks tab. */
export const kindsFrom = (first: SearchKind | undefined) =>
  [...KINDS].sort((a, b) => Number(b === first) - Number(a === first))

/** How many results there are of a kind: "50+" once there are as many as the search asks for at a time. */
export const countTextOf = (kind: SearchKind, results: SearchResults, limit: number) => {
  const isCut = kind !== 'rooms' && kind !== 'people' && results[kind].length >= limit
  return `${results[kind].length}${isCut ? '+' : ''}`
}

const itemsOf = (kind: SearchKind, results: SearchResults, shown: number): SearchItem[] => {
  if (kind === 'rooms') {
    return results.rooms.slice(0, shown).map((room) => ({ type: 'room', key: `room:${room.room_id}`, room }))
  }
  if (kind === 'people') {
    return results.people
      .slice(0, shown)
      .map((person) => ({ type: 'person', key: `person:${person.userId}`, ...person }))
  }
  if (kind !== 'files') {
    return results[kind].slice(0, shown).map((message) => ({ type: 'message', key: `message:${message.id}`, message }))
  }
  // Photos and videos as a grid, then the rest as rows
  const files = results.files.slice(0, shown)
  const photos = files.filter(isMedia)
  return [
    ...photos.flatMap((photo, index): SearchItem[] =>
      index % PHOTO_COLUMNS === 0
        ? [{ type: 'photos', key: `photos:${photo.id}`, files: photos.slice(index, index + PHOTO_COLUMNS) }]
        : [],
    ),
    ...files
      .filter((file) => !isMedia(file))
      .map((file): SearchItem => ({ type: 'file', key: `file:${file.id}`, file })),
  ]
}

type Options = {
  kind: SearchKind | 'all'
  // In the order to show them
  kinds: SearchKind[]
  filters: SearchFilters
  hasWords: boolean
  limit: number
}

/**
 * The rows of a search's results. A kind's own tab shows all it has. All shows a few of each kind under its heading,
 * or everything when only one kind has any. There, a search with words shows only files whose own name has them, as
 * their messages are there already, and one for photos, files or voice notes shows those alone, not the messages they
 * are on. `fullKind` is the kind shown whole, if any, which can ask for more.
 */
const searchItemsOf = (results: SearchResults, { kind, kinds, filters, hasWords, limit }: Options) => {
  if (kind !== 'all') return { items: itemsOf(kind, results, Infinity), fullKind: kind }

  const isForFiles = filters.has !== null && Boolean(KINDS_BY_HAS[filters.has])
  const inAll: SearchResults = {
    ...results,
    messages: isForFiles ? [] : results.messages,
    files: hasWords && !isForFiles ? results.files.filter((file) => file.is_name_match) : results.files,
  }
  const filled = kinds.filter(($kind) => inAll[$kind].length > 0)
  const onlyKind = filled.length === 1 ? filled[0] : undefined
  const shown = onlyKind ? Infinity : SHOWN_IN_ALL
  const items = filled.flatMap(($kind): SearchItem[] => [
    {
      type: 'header',
      key: `header:${$kind}`,
      kind: $kind,
      title: $kind === 'files' && filters.has && isForFiles ? HAS_LABELS[filters.has] : KIND_LABELS[$kind],
      count: countTextOf($kind, results, limit),
      hasMore: results[$kind].length > Math.min(shown, inAll[$kind].length),
    },
    ...itemsOf($kind, inAll, shown),
  ])
  return { items, fullKind: onlyKind ?? null }
}

export default searchItemsOf
