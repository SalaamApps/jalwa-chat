import { ftsQueryOf } from '@jalwa/client/messageSearch'
import parseJsonColumn from '@jalwa/client/parseJsonColumn'
import type { RoomListRow } from '@jalwa/client/queries/selectRoomList'
import { dateRangeOf, filtersOn, type SearchFilters } from '@jalwa/client/searchFilters'
import type { SearchKind, SearchResults } from '@jalwa/client/searchItemsOf'
import { hasEveryWord, wordsIn } from '@jalwa/client/searchWords'

import useFileSearch from './useFileSearch.ts'
import useMessageSearch from './useMessageSearch.ts'

// One letter matches nearly every message
const SHORTEST_WORDS = 2

export type Search = {
  words: string
  // The words once typing pauses, which messages and files wait for
  pausedWords: string
  filters: SearchFilters
  kind: SearchKind | 'all'
  // The most messages, tasks and files to find
  limit: number
}

type Options = {
  userId: string
  workspaceId: string
  rooms: RoomListRow[]
  people: { userId: string; name: string }[]
  now: Date
}

const queryOf = ({ words, pausedWords }: Search) =>
  [words, pausedWords].every((each) => each.trim().length >= SHORTEST_WORDS) ? ftsQueryOf(pausedWords) : ''

/**
 * What a search finds in the open workspace, on the device, kept live: rooms and people by name, and messages, tasks and
 * files by their words and filters. With neither, a kind's own tab lists all there is of it. Finds nothing for null.
 */
const useSearchResults = (
  search: Search | null,
  { userId, workspaceId, rooms, people, now }: Options,
): SearchResults & { isSettled: boolean; error: Error | undefined } => {
  const query = search ? queryOf(search) : ''
  const filters = search?.filters
  const isFiltered = filters !== undefined && filtersOn(filters).length > 0
  const messageSearch =
    search && (query || isFiltered || search.kind !== 'all')
      ? {
          workspaceId,
          userId,
          query,
          limit: search.limit,
          authorUserId: search.filters.authorUserId,
          roomId: search.filters.roomId,
          has: search.filters.has,
          roomLabelId: search.filters.roomLabelId,
          only: search.filters.only,
          ...(search.filters.date && dateRangeOf(search.filters.date, now)),
        }
      : null
  // Browsing a kind, with nothing typed or chosen, reads that kind alone
  const searchFor = (kind: SearchKind) => (query || isFiltered || search?.kind === kind ? messageSearch : null)
  const tasks = useMessageSearch(searchFor('tasks'), { areTasks: true })
  const messages = useMessageSearch(searchFor('messages'))
  const files = useFileSearch(searchFor('files'))

  const words = wordsIn(search?.words ?? '')
  // A filter on who, where, what or when is about messages, so names step aside
  const isAboutMessages = filters && filtersOn({ ...filters, roomLabelId: null }).length > 0
  const labelId = filters?.roomLabelId
  const hasRooms = search && !isAboutMessages && (words.length > 0 || labelId || search.kind === 'rooms')
  const hasPeople = search && !isFiltered && (words.length > 0 || search.kind === 'people')

  return {
    rooms: hasRooms
      ? rooms.filter(
          (room) =>
            hasEveryWord(room.name, words) &&
            (!labelId || parseJsonColumn<string[]>(room.label_ids, []).includes(labelId)),
        )
      : [],
    people: hasPeople ? people.filter((person) => person.userId !== userId && hasEveryWord(person.name, words)) : [],
    tasks: tasks.results,
    messages: messages.results,
    files: files.results,
    isSettled:
      (search === null || search.words === search.pausedWords) &&
      !tasks.isLoading &&
      !messages.isLoading &&
      !files.isLoading,
    error: tasks.error ?? messages.error ?? files.error,
  }
}

export default useSearchResults
