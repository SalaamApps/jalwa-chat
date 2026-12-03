import { toEditableText } from '@jalwa/client/mentionText'
import { ftsQueryOf, MATCH_END, MATCH_START, type MessageSearchRow, type SearchHas } from '@jalwa/client/messageSearch'
import type { RoomListRow } from '@jalwa/client/queries/selectRoomList'
import useMessageSearch from '@jalwa/hooks/useMessageSearch'
import { stripFormatting } from '@jalwa/shared/formatting'
import useHiddenPeople from '@jalwa/hooks/useHiddenPeople'
import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

import { useSession } from '../auth/SessionContext.tsx'
import Avatar from '../components/Avatar.tsx'
import Sheet from '../components/Sheet.tsx'
import SheetAction from '../components/SheetAction.tsx'
import formatListTime from '../rooms/formatListTime.ts'
import { Chip } from '../rooms/RoomFilters.tsx'
import { useOpenRoom } from '../shell/SplitView.tsx'
import useTheme from '../theme/useTheme.ts'

export type SearchFilters = {
  roomId: string | null
  authorUserId: string | null
  has: SearchHas | null
  roomLabelId: string | null
}

export const NO_FILTERS: SearchFilters = { roomId: null, authorUserId: null, has: null, roomLabelId: null }

export const hasFilters = (filters: SearchFilters) => Object.values(filters).some((value) => value !== null)

type Props = {
  search: string
  workspaceId: string
  filters: SearchFilters
  onFilters: (filters: SearchFilters) => void
  rooms: RoomListRow[]
  // Room labels, to narrow to rooms that have one
  labels: { id: string; name: string }[]
  namesById: Map<string, string>
  nameOf: (userId: string) => string
  // Remembers the search once something it found is opened
  onOpened: () => void
  // Changes the words, such as clearing a person's name once their messages show
  onSearch: (search: string) => void
}

const KINDS: { has: SearchHas; label: string }[] = [
  { has: 'photos', label: 'Photos' },
  { has: 'files', label: 'Files' },
  { has: 'voice', label: 'Voice notes' },
]
const RESULTS_SHOWN = 50
const PEOPLE_SHOWN = 5
// Messages wait for a pause in typing, and two letters, as one matches nearly every message
const TYPING_PAUSE_MS = 200
const SHORTEST_WORDS = 2
// What's left of a mention a snippet cut through, which can't be shown as a name
const CUT_MENTION = /<@[^>\s]*>?|@[0-9a-f]{8}-[0-9a-f-]*/g

// A result's text as one line, for screen readers
const plainSnippetOf = (snippet: string, nameOf: (userId: string) => string) =>
  stripFormatting(toEditableText(snippet, nameOf))
    .replace(CUT_MENTION, '')
    .replace(new RegExp(`${MATCH_START}|${MATCH_END}`, 'g'), '')
    .replace(/\s+/g, ' ')

// A result's text, its matched words in bold, mentions as names and no formatting marks
const Snippet = ({
  snippet,
  nameOf,
  color,
}: {
  snippet: string
  nameOf: (userId: string) => string
  color: string
}) => {
  const text = stripFormatting(toEditableText(snippet, nameOf)).replace(CUT_MENTION, '@…').replace(/\s+/g, ' ')
  const pieces = text.split(new RegExp(`${MATCH_START}|${MATCH_END}`))
  return (
    <Text style={[styles.snippet, { color }]} numberOfLines={2}>
      {pieces.map((piece, index) => (
        // Pieces alternate between around a match and the match itself
        <Text key={index} style={index % 2 === 1 ? styles.match : undefined}>
          {piece}
        </Text>
      ))}
    </Text>
  )
}

/**
 * What the Rooms tab's search finds beyond rooms: people by name, and messages on the phone by their words, with chips
 * to narrow them to a room, a person, photos, files or voice notes, or rooms with a label. A message opens its room at
 * it, highlighted, or its thread.
 */
const SearchResults = (props: Props) => {
  const { search, filters, onFilters, nameOf } = props
  const theme = useTheme()
  const { session } = useSession()
  const openRoom = useOpenRoom()
  const [picking, setPicking] = useState<'room' | 'person' | null>(null)
  const { hiddenUserIds } = useHiddenPeople()
  const [typed, setTyped] = useState(search)
  useEffect(() => {
    const timer = setTimeout(() => {
      setTyped(search)
    }, TYPING_PAUSE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [search])
  const query = typed.trim().length >= SHORTEST_WORDS ? ftsQueryOf(typed) : ''
  const messageSearch =
    query || hasFilters(filters)
      ? { workspaceId: props.workspaceId, userId: session?.userId ?? '', query, limit: RESULTS_SHOWN, ...filters }
      : null
  const messages = useMessageSearch(messageSearch)
  const tasks = useMessageSearch(messageSearch, { areTasks: true })
  const isLoading = messages.isLoading || tasks.isLoading
  const error = messages.error ?? tasks.error
  const results = [...messages.results, ...tasks.results].sort((a, b) =>
    (b.created_at ?? '').localeCompare(a.created_at ?? ''),
  )
  const words = search.trim().toLowerCase()
  // Someone the person hid stays hidden here too
  const people = [...props.namesById].filter(([personId]) => !hiddenUserIds.has(personId))
  const found = words ? people.filter(([, name]) => name.toLowerCase().includes(words)).slice(0, PEOPLE_SHOWN) : []
  const roomName = props.rooms.find((room) => room.room_id === filters.roomId)?.name

  const set = (change: Partial<SearchFilters>) => {
    onFilters({ ...filters, ...change })
  }

  const open = (row: MessageSearchRow) => {
    props.onOpened()
    openRoom(row.room_id, {
      place: { messageId: row.id, threadRootId: row.thread_id, threadUserId: row.thread_user_id },
    })
  }

  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps='handled'
        contentContainerStyle={styles.chips}
      >
        <Chip
          testID='search-filter-room'
          label={roomName ? `In ${roomName}` : 'In a room'}
          isSelected={filters.roomId !== null}
          onPress={() => {
            if (filters.roomId) set({ roomId: null })
            else setPicking('room')
          }}
        />
        <Chip
          testID='search-filter-person'
          label={filters.authorUserId ? `From ${nameOf(filters.authorUserId)}` : 'From someone'}
          isSelected={filters.authorUserId !== null}
          onPress={() => {
            if (filters.authorUserId) set({ authorUserId: null })
            else setPicking('person')
          }}
        />
        {KINDS.map((each) => (
          <Chip
            key={each.has}
            testID={`search-filter-${each.has}`}
            label={each.label}
            isSelected={filters.has === each.has}
            onPress={() => {
              set({ has: filters.has === each.has ? null : each.has })
            }}
          />
        ))}
        {props.labels.map((label) => (
          <Chip
            key={label.id}
            testID={`search-filter-label-${label.name}`}
            label={label.name}
            isSelected={filters.roomLabelId === label.id}
            onPress={() => {
              set({ roomLabelId: filters.roomLabelId === label.id ? null : label.id })
            }}
          />
        ))}
      </ScrollView>

      {found.length > 0 && (
        <>
          <Text style={[styles.section, { color: theme.textMuted }]} accessibilityRole='header'>
            People
          </Text>
          {found.map(([personId, name]) => (
            <Pressable
              key={personId}
              testID={`search-person-${name}`}
              accessibilityRole='button'
              accessibilityHint='Shows their messages'
              style={({ pressed }) => [styles.person, pressed && { backgroundColor: theme.pressed }]}
              onPress={() => {
                props.onOpened()
                // Their name was how to find them, not a word in their messages
                props.onSearch('')
                set({ authorUserId: personId })
              }}
            >
              <Avatar name={name} size={36} />
              <Text style={[styles.personName, { color: theme.text }]}>{name}</Text>
            </Pressable>
          ))}
        </>
      )}

      <Text style={[styles.section, { color: theme.textMuted }]} accessibilityRole='header'>
        Messages
      </Text>
      {results.map((row) => {
        const author = nameOf(row.author_user_id ?? '')
        return (
          <Pressable
            key={row.id}
            testID={`search-message-${row.id}`}
            accessibilityRole='button'
            accessibilityLabel={`${author} in ${row.room_name ?? 'a room'}: ${plainSnippetOf(row.snippet, nameOf)}`}
            accessibilityHint='Opens it in its room'
            style={({ pressed }) => [
              styles.message,
              { borderBottomColor: theme.line },
              pressed && { backgroundColor: theme.pressed },
            ]}
            onPress={() => {
              open(row)
            }}
          >
            <View style={styles.top}>
              <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
                {row.room_name ?? 'A room'} · {author}
              </Text>
              {row.created_at && (
                <Text style={[styles.meta, { color: theme.textMuted }]}>
                  {formatListTime(new Date(row.created_at), new Date())}
                </Text>
              )}
            </View>
            <Snippet snippet={row.snippet} nameOf={nameOf} color={theme.text} />
          </Pressable>
        )
      })}
      {error ? (
        <Text style={[styles.empty, { color: theme.textMuted }]}>
          Searching messages isn’t working on this phone. Rooms and people still show.
        </Text>
      ) : (
        !isLoading &&
        results.length === 0 &&
        (query || hasFilters(filters)) && (
          <Text style={[styles.empty, { color: theme.textMuted }]}>No messages on this phone match.</Text>
        )
      )}

      <Sheet
        visible={picking === 'room'}
        onClose={() => {
          setPicking(null)
        }}
      >
        <Text style={[styles.sheetTitle, { color: theme.text }]}>In a room</Text>
        <ScrollView style={styles.pickList}>
          {props.rooms.map((room) => (
            <SheetAction
              key={room.room_id}
              icon='chatbubbles-outline'
              label={room.name}
              onPress={() => {
                setPicking(null)
                set({ roomId: room.room_id })
              }}
            />
          ))}
        </ScrollView>
      </Sheet>
      <Sheet
        visible={picking === 'person'}
        onClose={() => {
          setPicking(null)
        }}
      >
        <Text style={[styles.sheetTitle, { color: theme.text }]}>From someone</Text>
        <ScrollView style={styles.pickList}>
          {[...people]
            .sort(([, a], [, b]) => a.localeCompare(b))
            .map(([personId, name]) => (
              <SheetAction
                key={personId}
                icon='person-outline'
                label={name}
                onPress={() => {
                  setPicking(null)
                  set({ authorUserId: personId })
                }}
              />
            ))}
        </ScrollView>
      </Sheet>
    </View>
  )
}

export default SearchResults

const styles = StyleSheet.create({
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  section: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 6,
  },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  personName: { fontSize: 16 },
  message: { paddingHorizontal: 16, paddingVertical: 10, gap: 3, borderBottomWidth: StyleSheet.hairlineWidth },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  meta: { fontSize: 13, flexShrink: 1 },
  snippet: { fontSize: 15 },
  match: { fontWeight: '700' },
  empty: { textAlign: 'center', padding: 24, fontSize: 15 },
  sheetTitle: { fontSize: 18, fontWeight: '700', paddingVertical: 6 },
  pickList: { maxHeight: 420 },
})
