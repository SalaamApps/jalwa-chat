import useLabels from '@jalwa/hooks/useLabels'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import useRoomList from '@jalwa/hooks/useRoomList'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

import SearchResults, { hasFilters, NO_FILTERS, type SearchFilters } from './SearchResults.tsx'
import useRecentSearches from './useRecentSearches.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Icon from '../components/Icon.tsx'
import RoomList from '../rooms/RoomList.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

type Props = {
  search: string
  isFocused: boolean
  setSearch: (search: string) => void
  // A search asked for from elsewhere, such as a hashtag tapped in a room, to show at once, and when it was asked
  asked?: { search: string; roomId: string | null; at: string } | null
}

/**
 * The Rooms tab, with its search: the rooms as ever; the recent searches while the empty search is focused; and, once
 * there are words or a filter, the rooms, people and messages they find.
 */
const RoomsWithSearch = ({ search, isFocused, setSearch, asked = null }: Props) => {
  const theme = useTheme()
  const { session } = useSession()
  const { workspace } = useWorkspace()
  const userId = session?.userId ?? ''
  const { namesById, nameOf } = usePeopleNames(workspace.id)
  const { roomLabels } = useLabels({ organisationId: workspace.organisationId, workspaceId: workspace.id })
  const rooms = useRoomList({ userId, workspaceId: workspace.id })
  const recent = useRecentSearches(userId)
  const [filters, setFilters] = useState<SearchFilters>(NO_FILTERS)
  // A switch of workspace leaves the last one's filters behind
  const [filtersWorkspace, setFiltersWorkspace] = useState(workspace.id)
  if (filtersWorkspace !== workspace.id) {
    setFiltersWorkspace(workspace.id)
    setFilters(NO_FILTERS)
  }
  // Once, then the route forgets it, so going back to the tab later doesn't search again
  const router = useRouter()
  useEffect(() => {
    if (!asked) return
    setSearch(asked.search)
    setFilters({ ...NO_FILTERS, roomId: asked.roomId })
    router.setParams({ search: undefined, inRoom: undefined, askedAt: undefined })
  }, [asked?.search, asked?.roomId, asked?.at])
  const hasWords = Boolean(search.trim())
  // Leaving the tab leaves the filters, so coming back shows the rooms
  useFocusEffect(
    useCallback(
      () => () => {
        setFilters(NO_FILTERS)
      },
      [],
    ),
  )

  const results = (roomRows: typeof rooms.data) => (
    <SearchResults
      search={search}
      workspaceId={workspace.id}
      filters={filters}
      onFilters={setFilters}
      rooms={roomRows}
      labels={roomLabels}
      namesById={namesById}
      nameOf={nameOf}
      onOpened={() => {
        recent.remember(search)
      }}
      onSearch={setSearch}
    />
  )

  // A filter on its own, such as after tapping a person, shows its messages without the rooms, as does a search inside
  // one room, such as a tapped hashtag's
  if (filters.roomId !== null || (!hasWords && hasFilters(filters))) {
    return (
      <ScrollView keyboardDismissMode='on-drag' keyboardShouldPersistTaps='handled'>
        {results(rooms.data)}
      </ScrollView>
    )
  }

  const recentSearches = isFocused && !hasWords && recent.recent.length > 0 && (
    <View>
      <View style={styles.recentTitle}>
        <Text style={[styles.section, { color: theme.textMuted }]} accessibilityRole='header'>
          Recent searches
        </Text>
        <Pressable testID='search-recent-clear' accessibilityRole='button' hitSlop={8} onPress={recent.clear}>
          <Text style={{ color: theme.accent, fontWeight: '600' }}>Clear</Text>
        </Pressable>
      </View>
      {recent.recent.map((each) => (
        <Pressable
          key={each}
          testID={`search-recent-${each}`}
          accessibilityRole='button'
          style={({ pressed }) => [styles.recent, pressed && { backgroundColor: theme.pressed }]}
          onPress={() => {
            setSearch(each)
          }}
        >
          <Icon name='time-outline' size={18} color={theme.textMuted} />
          <Text style={{ color: theme.text, fontSize: 16 }}>{each}</Text>
        </Pressable>
      ))}
    </View>
  )

  return <RoomList search={search} top={recentSearches || undefined} searchFooter={hasWords ? results : undefined} />
}

export default RoomsWithSearch

const styles = StyleSheet.create({
  recentTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 16 },
  section: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  recent: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
})
