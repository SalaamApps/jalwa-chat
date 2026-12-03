import type { FileSearchRow } from '@jalwa/client/fileSearch'
import { MATCH_END, MATCH_START, type MessageSearchRow } from '@jalwa/client/messageSearch'
import type { RoomListRow } from '@jalwa/client/queries/selectRoomList'
import { AttachmentKind } from '@jalwa/shared/messages'
import { describe, expect, it, vi } from 'vitest'

import resultTextOf from '../src/search/resultTextOf.ts'
import {
  dateChoicesOf,
  dateRangeOf,
  filterLabelOf,
  filtersOn,
  NO_FILTERS,
  type SearchFilters,
} from '../src/search/searchFilters.ts'
import searchItemsOf, {
  countTextOf,
  kindsFrom,
  type SearchKind,
  type SearchResults,
} from '../src/search/searchItemsOf.ts'
import { hasEveryWord, hasWordStartingWith, markWords, wordsIn } from '../src/search/searchWords.ts'
import suggestionsOf from '../src/search/suggestionsOf.ts'
import type { RecentSearch } from '../src/search/useRecentSearches.ts'

vi.mock('expo-router', () => ({}))
vi.mock('expo-secure-store', () => ({}))

const { readRecents, recentOf, withRecent } = await import('../src/search/useRecentSearches.ts')

const NOW = new Date(2026, 11, 3, 12, 0)
const marked = (text: string) => text.replaceAll(MATCH_START, '[').replaceAll(MATCH_END, ']')

describe('searchWords', () => {
  it('should find every word in a name, anywhere in it, ignoring case and accents', () => {
    expect(hasEveryWord('7B Parents', wordsIn('parents 7b'))).toBe(true)
    expect(hasEveryWord('Zoë’s café', wordsIn("ZOE'S cafe"))).toBe(true)
    expect(hasEveryWord('7B Parents', wordsIn('7b science'))).toBe(false)
  })

  it('should tell where a word starts with what is typed', () => {
    expect(hasWordStartingWith('Year 8 trip', 'tri')).toBe(true)
    expect(hasWordStartingWith('Year 8 trip', '8 tr')).toBe(true)
    expect(hasWordStartingWith('Year 8 trip', 'rip')).toBe(false)
    expect(hasWordStartingWith('Strip trip', 'trip')).toBe(true)
  })

  it('should mark the words a name has, joining those that touch', () => {
    expect(marked(markWords('🎉 Café club', wordsIn('cafe lub')))).toBe('🎉 [Café] c[lub]')
    expect(marked(markWords('Football', wordsIn('foot tball')))).toBe('[Football]')
    expect(markWords('Football', [])).toBe('Football')
  })
})

describe('searchFilters', () => {
  it('should offer the last days and a year of months, naming the year once it is another', () => {
    const labels = dateChoicesOf(NOW).map((date) => date.label)
    expect(labels.slice(0, 6)).toEqual(['Today', 'Yesterday', 'Last 7 days', 'Last 30 days', 'December', 'November'])
    expect(dateChoicesOf(new Date(2026, 1, 3)).map((date) => date.label)[6]).toBe('December 2025')
  })

  it('should turn a date into where it starts and ends, the day after its last', () => {
    const range = (since: Date, until: Date) => ({ since: since.toISOString(), until: until.toISOString() })
    expect(dateRangeOf('today', NOW)).toEqual(range(new Date(2026, 11, 3), new Date(2026, 11, 4)))
    expect(dateRangeOf('yesterday', NOW)).toEqual(range(new Date(2026, 11, 2), new Date(2026, 11, 3)))
    expect(dateRangeOf('last7', NOW)).toEqual(range(new Date(2026, 10, 27), new Date(2026, 11, 4)))
    expect(dateRangeOf('2026-12', NOW)).toEqual(range(new Date(2026, 11, 1), new Date(2027, 0, 1)))
  })

  it('should name a filter, or say nothing of a room or person no longer here', () => {
    const names = {
      personName: (userId: string) => (userId === 'sam' ? 'Sam Patel' : undefined),
      roomName: () => undefined,
      labelName: () => 'Clubs',
      now: NOW,
    }
    const filters: SearchFilters = { ...NO_FILTERS, authorUserId: 'sam', roomId: 'gone', has: 'photos' }
    expect(filtersOn(filters).map((filter) => filterLabelOf(filter, names))).toEqual(['From Sam Patel', null, 'Photos'])
  })
})

describe('suggestionsOf', () => {
  const options = {
    filters: NO_FILTERS,
    people: [
      { userId: 'priya', name: 'Priya Khan' },
      { userId: 'sam', name: 'Sam Patel' },
    ],
    rooms: [{ room_id: 'trip', name: 'Year 8 trip' }],
    now: NOW,
  }
  const offered = (search: string, filters = NO_FILTERS) =>
    suggestionsOf(search, { ...options, filters }).map(({ filter, rest }) => [filter.key, filter.value, rest])

  it('should offer the filters the last words could mean, keeping the words before them', () => {
    expect(offered('trip pri')).toEqual([['authorUserId', 'priya', 'trip']])
    expect(offered('volcano priya kh')).toEqual([['authorUserId', 'priya', 'volcano']])
    expect(offered('forms last 7 d')).toEqual([['date', 'last7', 'forms']])
    expect(offered('nov')).toEqual([['date', '2026-11', '']])
    expect(offered('trip photo')).toEqual([['has', 'photos', 'trip']])
    expect(offered('trip')).toEqual([['roomId', 'trip', '']])
  })

  it('should offer nothing for fewer than three letters, or a filter already on', () => {
    expect(offered('pr')).toEqual([])
    expect(offered('trip pri', { ...NO_FILTERS, authorUserId: 'sam' })).toEqual([])
  })
})

describe('searchItemsOf', () => {
  const message = (id: string) => ({ id }) as MessageSearchRow
  const file = (id: string, kind: AttachmentKind, isNameMatch = 0) =>
    ({ id, kind, is_name_match: isNameMatch }) as FileSearchRow
  const results: SearchResults = {
    rooms: [{ room_id: 'trip' } as RoomListRow],
    people: [],
    tasks: [message('form')],
    messages: ['a', 'b', 'c', 'd'].map(message),
    files: [
      file('named', AttachmentKind.file, 1),
      file('p1', AttachmentKind.image),
      file('p2', AttachmentKind.video),
      file('p3', AttachmentKind.image),
      file('p4', AttachmentKind.image),
    ],
  }
  const keysOf = (
    given: SearchResults,
    options: { kind?: SearchKind | 'all'; first?: SearchKind; filters?: SearchFilters; hasWords?: boolean } = {},
  ) => {
    const { items, fullKind } = searchItemsOf(given, {
      kind: options.kind ?? 'all',
      kinds: kindsFrom(options.first),
      filters: options.filters ?? NO_FILTERS,
      hasWords: options.hasWords ?? true,
      limit: 50,
    })
    const keys = items.map((item) =>
      item.type === 'header' ? `${item.title} ${item.count}${item.hasMore ? ' +' : ''}` : `  ${item.key}`,
    )
    return { keys, fullKind }
  }

  it('should show three of each kind in All, with only the files whose own name has the words', () => {
    expect(keysOf(results)).toEqual({
      keys: [
        'Rooms 1',
        '  room:trip',
        'Tasks 1',
        '  message:form',
        'Messages 4 +',
        '  message:a',
        '  message:b',
        '  message:c',
        'Files 5 +',
        '  file:named',
      ],
      fullKind: null,
    })
  })

  it('should put the kind it was opened from first', () => {
    expect(keysOf(results, { first: 'tasks' }).keys[0]).toBe('Tasks 1')
    expect(kindsFrom('tasks')).toEqual(['tasks', 'rooms', 'people', 'messages', 'files'])
    // A link can ask for anything
    expect(kindsFrom('nothing' as SearchKind)).toEqual(kindsFrom(undefined))
  })

  it('should show photos as a grid, and leave out the messages they are on when they are what is searched for', () => {
    const photos = { ...results, rooms: [], tasks: [], files: results.files.slice(1) }
    expect(keysOf(photos, { filters: { ...NO_FILTERS, has: 'photos' } })).toEqual({
      keys: ['Photos 4', '  photos:p1', '  photos:p4'],
      fullKind: 'files',
    })
    expect(keysOf(results, { kind: 'files' }).keys).toEqual(['  photos:p1', '  photos:p4', '  file:named'])
  })

  it('should show all of the only kind that has any, and of a kind on its own tab', () => {
    const only = { ...results, rooms: [], tasks: [], files: [] }
    expect(keysOf(only).keys).toHaveLength(5)
    expect(keysOf(only).fullKind).toBe('messages')
    expect(keysOf(results, { kind: 'messages' }).keys).toHaveLength(4)
  })

  it('should count up to as many as the search asks for', () => {
    expect(countTextOf('messages', results, 50)).toBe('4')
    expect(countTextOf('messages', results, 4)).toBe('4+')
    expect(countTextOf('rooms', results, 1)).toBe('1')
  })
})

describe('resultTextOf', () => {
  const row = (extra: Partial<MessageSearchRow>) =>
    ({ snippet: '', poll_question: null, attachment_kind: null, attachment_count: 0, ...extra }) as MessageSearchRow
  const nameOf = () => 'Sam'

  it('should give a message as one line: its text, its poll, or what it holds', () => {
    const snippet = `*Hand in* your ${MATCH_START}volcano${MATCH_END}\n<@ab12cd34-0000-4000-8000-000000000000> …<@ab12`
    expect(marked(resultTextOf(row({ snippet }), [], nameOf))).toBe('Hand in your [volcano] @Sam …@…')
    expect(marked(resultTextOf(row({ poll_question: 'Which day?' }), ['day'], nameOf))).toBe('Poll: Which [day]?')
    expect(resultTextOf(row({ attachment_kind: AttachmentKind.image, attachment_count: 3 }), [], nameOf)).toBe(
      '3 photos',
    )
  })
})

describe('recent searches', () => {
  const words = (text: string, filters: Partial<SearchFilters> = {}, workspaceId = 'north'): RecentSearch => ({
    type: 'words',
    workspaceId,
    words: text,
    filters: { ...NO_FILTERS, ...filters },
  })

  it('should put a search first, once whatever its case, keeping the newest five of each workspace', () => {
    expect(withRecent([words('volcano'), words('trip')], words('Trip'))).toEqual([words('Trip'), words('volcano')])
    expect(withRecent([words('trip')], words('trip', { has: 'photos' }))).toHaveLength(2)
    const kept = ['a', 'b', 'c', 'd', 'e'].map((text) => words(text))
    const elsewhere = words('south', {}, 'south')
    expect(withRecent([...kept, elsewhere], words('new'))).toEqual([words('new'), ...kept.slice(0, 4), elsewhere])
  })

  it('should remember a search by its words and filters, one person alone as them, and browsing as nothing', () => {
    const recent = (text: string, filters: Partial<SearchFilters>) =>
      recentOf({ workspaceId: 'north', words: text, filters: { ...NO_FILTERS, ...filters } })
    expect(recent(' trip ', { has: 'photos' })).toEqual(words('trip', { has: 'photos' }))
    expect(recent('', { authorUserId: 'sam' })).toEqual({ type: 'person', workspaceId: 'north', userId: 'sam' })
    expect(recent('', { authorUserId: 'sam', has: 'photos' })).toEqual(
      words('', { authorUserId: 'sam', has: 'photos' }),
    )
    expect(recent(' ', {})).toBeNull()
  })

  it('should read back what it kept, and leave out the plain words an earlier version kept', () => {
    expect(readRecents(JSON.stringify(['volcano', words('trip')]))).toEqual([words('trip')])
    expect(readRecents(null)).toEqual([])
  })
})
