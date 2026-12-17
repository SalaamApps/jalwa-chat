import useWorkspaceTags from '@jalwa/hooks/useWorkspaceTags'
import useHiddenPeople from '@jalwa/hooks/useHiddenPeople'
import useLabels from '@jalwa/hooks/useLabels'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import useRoomList from '@jalwa/hooks/useRoomList'
import useSavedMessages from '@jalwa/hooks/useSavedMessages'
import useTasks from '@jalwa/hooks/useTasks'
import { useEffect, useMemo, useState } from 'react'
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

import SearchChip from './SearchChip.tsx'
import {
  filterLabelOf,
  filtersOn,
  NO_FILTERS,
  type SearchFilter,
  type SearchFilters,
  type SearchNames,
} from '@jalwa/client/searchFilters'
import SearchField from './SearchField.tsx'
import SearchFiltersSheet from './SearchFiltersSheet.tsx'
import searchItemsOf, { countTextOf, KIND_LABELS, kindsFrom, type SearchKind } from '@jalwa/client/searchItemsOf'
import SearchResultList from './SearchResultList.tsx'
import SearchStart from './SearchStart.tsx'
import SearchTabs from './SearchTabs.tsx'
import suggestionsOf from '@jalwa/client/suggestionsOf'
import useRecentSearches, { recentOf, type RecentSearch } from './useRecentSearches.ts'
import useSearchResults from '@jalwa/hooks/useSearchResults'
import { useSession } from '../auth/SessionContext.tsx'
import RoomActionsSheet from '../rooms/RoomActionsSheet.tsx'
import type { AskedSearch, RoomPlace } from '../shell/SplitView.tsx'
import taskSummaryOf from '@jalwa/client/taskSummaryOf'
import useTheme from '../theme/useTheme.ts'
import MiniPlayer from '../voice/MiniPlayer.tsx'
import RecordingBar from '../voice/RecordingBar.tsx'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

// Messages and files wait for a pause in typing
const TYPING_PAUSE_MS = 200
// More come on reaching the end
const PAGE_SIZE = 50

type SearchState = { words: string; filters: SearchFilters; kind: SearchKind | 'all'; limit: number }

type Props = {
  asked: AskedSearch
  onClose: () => void
  onOpenRoom: (roomId: string, options?: { place?: RoomPlace }) => void
}

/**
 * The search of everything in the open workspace, on the phone: rooms, people, tasks, messages and files. Before
 * typing it shows shortcuts and the last few searches; then what it found, with a tab for each kind, filters behind one
 * button, and names and dates typed offered as filters.
 */
const SearchScreen = ({ asked, onClose, onOpenRoom }: Props) => {
  const theme = useTheme()
  const { session } = useSession()
  const { workspace } = useWorkspace()
  const userId = session?.userId ?? ''

  const { data: rooms } = useRoomList({ userId, workspaceId: workspace.id })
  const { namesById, nameOf } = usePeopleNames(workspace.id)
  const { hiddenUserIds } = useHiddenPeople()
  const { roomLabels } = useLabels({ organisationId: workspace.organisationId, workspaceId: workspace.id })
  const { savedByMessage } = useSavedMessages()
  const { asked: tasksAsked, sent: tasksSent } = useTasks({ userId, workspaceId: workspace.id })
  const { recents, remember, forget, clear } = useRecentSearches(userId)

  const [search, setSearch] = useState<SearchState>({
    words: asked.words ?? '',
    filters: { ...NO_FILTERS, roomId: asked.roomId ?? null },
    kind: 'all',
    limit: PAGE_SIZE,
  })
  const { words, filters, kind, limit } = search
  const [pausedWords, setPausedWords] = useState(words)
  const [isFiltering, setFiltering] = useState(false)
  const [heldRoomId, setHeldRoomId] = useState<string | null>(null)
  // When the search opened, so times and dates don't shift under it
  const [now] = useState(() => new Date())

  useEffect(() => {
    const timer = setTimeout(() => {
      setPausedWords(words)
    }, TYPING_PAUSE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [words])

  // Someone the person hid stays hidden here too
  const people = useMemo(
    () =>
      [...namesById]
        .filter(([personId]) => !hiddenUserIds.has(personId))
        .map(([personId, name]) => ({ userId: personId, name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [namesById, hiddenUserIds],
  )
  const names = useMemo((): SearchNames => {
    const roomNames = new Map(rooms.map((room) => [room.room_id, room.name]))
    const labelNames = new Map(roomLabels.map((label) => [label.id, label.name]))
    return {
      // Someone hidden has no name here, which takes the recent searches for them out of sight
      personName: (personId) => (hiddenUserIds.has(personId) ? undefined : namesById.get(personId)),
      roomName: (roomId) => roomNames.get(roomId),
      labelName: (labelId) => labelNames.get(labelId),
      now,
    }
  }, [rooms, roomLabels, namesById, hiddenUserIds, now])
  const taskSummaries = useMemo(() => {
    // The last for a message counts: the person's own, then one of someone they look after, then one they sent
    const tasks = [
      ...tasksSent,
      ...tasksAsked.filter((task) => task.for_user_id !== userId),
      ...tasksAsked.filter((task) => task.for_user_id === userId),
    ]
    return new Map(tasks.map((task) => [task.message_id, taskSummaryOf(task, now)]))
  }, [tasksAsked, tasksSent, userId, now])

  const context = { userId, workspaceId: workspace.id, rooms, people, now }
  const suggestions = suggestionsOf(words, { filters, people, rooms, now })
  const kinds = kindsFrom(asked.first)
  const found = useSearchResults({ words, pausedWords, filters, kind, limit }, context)
  const rowsOf = (results: typeof found, hasWords: boolean) => {
    const isOpen = (messageId: string) => taskSummaries.get(messageId)?.isOpen ?? false
    const tasks = [...results.tasks].sort((a, b) => Number(isOpen(b.id)) - Number(isOpen(a.id)))
    return searchItemsOf({ ...results, tasks }, { kind, kinds, filters, hasWords, limit })
  }
  const foundRows = rowsOf(found, Boolean(words.trim()))

  // While "trip pri" is offered as From Priya Patel, the results stay on "trip" rather than say there is nothing
  const isOffering = foundRows.items.length === 0 && suggestions.length > 0
  const rest = isOffering ? (suggestions[0]?.rest ?? '') : ''
  const foundByRest = useSearchResults(rest ? { words: rest, pausedWords: rest, filters, kind, limit } : null, context)
  const shown = rest ? foundByRest : found
  const { items, fullKind } = rest ? rowsOf(foundByRest, true) : foundRows
  const shownWords = rest || words

  const isStart = kind === 'all' && !words.trim() && filtersOn(filters).length === 0
  const tags = useWorkspaceTags(workspace.id, { isShown: isStart })
  const isCounted = Boolean(words.trim()) || filtersOn(filters).length > 0
  const heldRoom = rooms.find((room) => room.room_id === heldRoomId) ?? null

  // Any change starts again from the first page
  const change = (next: Partial<SearchState>) => {
    setSearch((current) => ({ ...current, limit: PAGE_SIZE, ...next }))
  }

  const handleFilter = ({ key, value }: SearchFilter, wordsLeft = words) => {
    change({ words: wordsLeft, filters: { ...filters, [key]: value } })
  }

  const handleOpenFilters = () => {
    Keyboard.dismiss()
    setFiltering(true)
  }

  const handleOpenRoom = (roomId: string) => {
    Keyboard.dismiss()
    remember({ type: 'room', workspaceId: workspace.id, roomId })
    onOpenRoom(roomId)
  }

  // Their name was how to find them, not a word in their messages
  const handleOpenPerson = (personId: string) => {
    Keyboard.dismiss()
    remember({ type: 'person', workspaceId: workspace.id, userId: personId })
    change({ words: '', filters: { ...NO_FILTERS, authorUserId: personId }, kind: 'all' })
  }

  const handleRecent = (recent: RecentSearch) => {
    if (recent.type === 'room') handleOpenRoom(recent.roomId)
    else if (recent.type === 'person') handleOpenPerson(recent.userId)
    else {
      Keyboard.dismiss()
      change({ words: recent.words, filters: recent.filters, kind: 'all' })
    }
  }

  const handleEndReached = () => {
    if (!fullKind || fullKind === 'rooms' || fullKind === 'people') return
    if (shown[fullKind].length >= limit) setSearch((current) => ({ ...current, limit: limit + PAGE_SIZE }))
  }

  const renderNothing = () => {
    // Said only once the search has finished, so it never flashes up between letters
    if (!shown.isSettled) return null
    if (isOffering && !rest) {
      return <Text style={[styles.note, { color: theme.textMuted }]}>Tap a suggestion to use it as a filter.</Text>
    }
    return (
      <View style={styles.nothing}>
        <Text style={[styles.nothingTitle, { color: theme.text }]}>
          {words.trim() ? `Nothing for “${words.trim()}”` : 'Nothing here'}
          {kind === 'all' ? '' : ` in ${KIND_LABELS[kind]}`}
        </Text>
        <Text style={[styles.note, { color: theme.textMuted }]}>Search looks through what’s on this phone.</Text>
        {kind !== 'all' && (
          <Pressable
            testID='search-everything'
            accessibilityRole='button'
            hitSlop={10}
            onPress={() => {
              change({ kind: 'all' })
            }}
          >
            <Text style={[styles.link, { color: theme.accent }]}>Search everything</Text>
          </Pressable>
        )}
      </View>
    )
  }

  const footer = shown.error ? (
    <Text style={[styles.note, { color: theme.textMuted }]}>
      Searching messages isn’t working on this phone. Rooms and people still show.
    </Text>
  ) : null

  const renderBody = () => {
    if (isStart) {
      return (
        <SearchStart
          recents={recents.filter((recent) => recent.workspaceId === workspace.id)}
          names={names}
          tags={tags}
          onTag={(tag) => {
            Keyboard.dismiss()
            change({ words: `#${tag}`, filters: NO_FILTERS, kind: 'all' })
          }}
          onFilter={(filter) => {
            Keyboard.dismiss()
            handleFilter(filter)
          }}
          onRecent={handleRecent}
          onForget={forget}
          onClear={() => {
            clear(workspace.id)
          }}
        />
      )
    }
    if (items.length === 0) {
      return (
        <ScrollView keyboardDismissMode='on-drag' keyboardShouldPersistTaps='handled'>
          {footer ?? renderNothing()}
        </ScrollView>
      )
    }
    return (
      <SearchResultList
        // Each kind starts at its top
        key={kind}
        items={items}
        words={shownWords}
        userId={userId}
        rooms={rooms}
        labels={roomLabels}
        savedByMessage={savedByMessage}
        taskSummaries={taskSummaries}
        now={now}
        nameOf={nameOf}
        footer={footer}
        onOpenRoom={handleOpenRoom}
        onHoldRoom={(room) => {
          Keyboard.dismiss()
          setHeldRoomId(room.room_id)
        }}
        onOpenPerson={handleOpenPerson}
        onOpenMessage={(place) => {
          Keyboard.dismiss()
          const recent = recentOf({ workspaceId: workspace.id, words: shownWords, filters })
          if (recent) remember(recent)
          onOpenRoom(place.room_id, {
            place: { messageId: place.messageId, threadRootId: place.thread_id, threadUserId: place.thread_user_id },
          })
        }}
        onSeeAll={($kind) => {
          Keyboard.dismiss()
          change({ kind: $kind })
        }}
        onEndReached={handleEndReached}
      />
    )
  }

  const filterCount = filtersOn(filters).length

  return (
    <View style={styles.screen}>
      <SearchField
        words={words}
        filterCount={filterCount}
        // A tapped hashtag comes with its words, so its results come first
        autoFocus={!asked.words}
        onChange={(text) => {
          change({ words: text })
        }}
        onClear={() => {
          change({ words: '', filters: NO_FILTERS, kind: 'all' })
        }}
        onFilters={handleOpenFilters}
        onClose={onClose}
      />
      <MiniPlayer />
      <RecordingBar />

      <SearchTabs
        kinds={kinds}
        kind={kind}
        countOf={($kind) => (isCounted && shown[$kind].length > 0 ? countTextOf($kind, shown, limit) : '')}
        onChange={($kind) => {
          change({ kind: $kind })
        }}
      />
      {(filterCount > 0 || suggestions.length > 0) && (
        <View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps='handled'
            contentContainerStyle={styles.chips}
          >
            {filtersOn(filters).map((filter) => {
              const label = filterLabelOf(filter, names) ?? 'Filter'
              return (
                <SearchChip
                  key={filter.key}
                  testID={`search-on-${label}`}
                  label={label}
                  kind='on'
                  onPress={() => {
                    change({ filters: { ...filters, [filter.key]: null } })
                  }}
                />
              )
            })}
            {suggestions.map((suggestion) => {
              const label = filterLabelOf(suggestion.filter, names) ?? ''
              return (
                <SearchChip
                  key={suggestion.filter.value}
                  testID={`search-suggestion-${label}`}
                  label={label}
                  kind='offered'
                  onPress={() => {
                    handleFilter(suggestion.filter, suggestion.rest)
                  }}
                />
              )
            })}
          </ScrollView>
        </View>
      )}

      <View style={styles.body}>{renderBody()}</View>

      <SearchFiltersSheet
        isShown={isFiltering}
        filters={filters}
        people={people}
        rooms={rooms}
        labels={roomLabels}
        names={names}
        onChange={($filters) => {
          change({ filters: $filters })
        }}
        onClose={() => {
          setFiltering(false)
        }}
      />
      <RoomActionsSheet
        room={heldRoom}
        onClose={() => {
          setHeldRoomId(null)
        }}
      />
    </View>
  )
}

export default SearchScreen

const styles = StyleSheet.create({
  screen: { flex: 1 },
  chips: { gap: 8, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 },
  body: { flex: 1 },
  nothing: { alignItems: 'center', gap: 4, paddingTop: 32 },
  nothingTitle: { fontSize: 17, fontWeight: '600', textAlign: 'center', paddingHorizontal: 24 },
  note: { fontSize: 15, textAlign: 'center', paddingHorizontal: 24, paddingVertical: 12 },
  link: { fontSize: 15, fontWeight: '600' },
})
