import { useRouter } from 'expo-router'
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react'
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import SidebarTabBar from './SidebarTabBar.tsx'
import useIsWide from './useIsWide.ts'
import Icon from '../components/Icon.tsx'
import useBackButton from '../components/useBackButton.ts'
import RoomScreen from '../room/RoomScreen.tsx'
import type { SearchKind } from '@jalwa/client/searchItemsOf'
import SearchScreen from '../search/SearchScreen.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

const SIDEBAR_MAX_WIDTH = 360
// On a small open foldable the room still needs most of the width
const SIDEBAR_MAX_SHARE = 0.4

// Where in a room to open, such as from a task or a saved message: a message to go to, and the thread it is in
export type RoomPlace = { messageId: string; threadRootId?: string | null; threadUserId?: string | null }

// A room in another workspace switches to it first
type OpenOptions = { place?: RoomPlace; workspaceId?: string }

// What a search starts with: words, such as a tapped hashtag, a room to look in, and the kind of result to put first
export type AskedSearch = { words?: string; roomId?: string; first?: SearchKind }

type OpenRoom = {
  selectedRoomId: string | null
  openRoom: (roomId: string, options?: OpenOptions) => void
  openSearch: (asked: AskedSearch) => void
}

const OpenRoomContext = createContext<OpenRoom | null>(null)

/**
 * Opens a room beside the list on a wide screen, or as its own screen on a phone, at a message if given. A room in
 * another workspace switches to that workspace first.
 */
export const useOpenRoom = () => {
  const router = useRouter()
  const split = useContext(OpenRoomContext)
  const { workspace, setWorkspaceId } = useWorkspace()

  return useCallback(
    (roomId: string, options: OpenOptions = {}) => {
      if (options.workspaceId && options.workspaceId !== workspace.id) setWorkspaceId(options.workspaceId)
      if (split) {
        split.openRoom(roomId, options)
        return
      }
      const { place } = options
      router.push({
        pathname: '/room/[roomId]',
        params: {
          roomId,
          ...(place && {
            messageId: place.messageId,
            ...(place.threadRootId && { threadRootId: place.threadRootId }),
            ...(place.threadUserId && { threadUserId: place.threadUserId }),
          }),
        },
      })
    },
    [split, router, workspace.id, setWorkspaceId],
  )
}

/** Opens the search in place of the list on a wide screen, beside the open room, or as its own screen on a phone. */
export const useOpenSearch = () => {
  const router = useRouter()
  const split = useContext(OpenRoomContext)

  return useCallback(
    (asked: AskedSearch) => {
      if (split) split.openSearch(asked)
      else router.push({ pathname: '/search', params: asked })
    },
    [split, router],
  )
}

// The room open beside the list, to show its row as selected
export const useSelectedRoomId = () => useContext(OpenRoomContext)?.selectedRoomId ?? null

/**
 * A tab's list on its own on a phone, or in a sidebar beside the open room on a wide screen, with the tabs under it.
 * Folding a foldable, or turning a phone upright, brings the phone layout back.
 */
const SplitView = ({ children }: { children: ReactNode }) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const isWide = useIsWide()
  const { width } = useWindowDimensions()
  const { workspace } = useWorkspace()
  // Each open is its own, so opening the room already shown at another message goes there afresh
  const [chosen, setChosen] = useState<{
    workspaceId: string
    roomId: string
    place?: RoomPlace
    openedAt: number
  } | null>(null)
  // The search open over the list, each its own, so a tag tapped while one is open searches afresh
  const [searching, setSearching] = useState<{ workspaceId: string; asked: AskedSearch; openedAt: number } | null>(null)
  const closeSearch = useCallback(() => {
    setSearching(null)
  }, [])
  // A switch of workspace closes the room and the search, which are no longer this list's to show
  if (chosen && chosen.workspaceId !== workspace.id) setChosen(null)
  if (searching && searching.workspaceId !== workspace.id) setSearching(null)
  const isSearching = isWide && searching !== null
  useBackButton(isSearching ? closeSearch : null)
  const selectedRoomId = chosen?.workspaceId === workspace.id ? chosen.roomId : null
  const openRoom = useMemo(
    () =>
      isWide
        ? {
            selectedRoomId,
            openRoom: (roomId: string, options: OpenOptions = {}) => {
              const workspaceId = options.workspaceId ?? workspace.id
              // Opening the room already shown, at no message, leaves it as it is, draft and thread and all
              setChosen((current) =>
                current?.roomId === roomId && current.workspaceId === workspaceId && !options.place
                  ? current
                  : { workspaceId, roomId, place: options.place, openedAt: Date.now() },
              )
            },
            openSearch: (asked: AskedSearch) => {
              setSearching({ workspaceId: workspace.id, asked, openedAt: Date.now() })
            },
          }
        : null,
    [isWide, selectedRoomId, workspace.id],
  )

  const sidebarWidth = Math.min(SIDEBAR_MAX_WIDTH, Math.round(width * SIDEBAR_MAX_SHARE))

  // The same tree either way, so turning the screen keeps the list's scroll and any open sheet
  return (
    <OpenRoomContext value={openRoom}>
      <View style={styles.row}>
        <View
          testID={isWide ? 'sidebar' : undefined}
          style={
            isWide
              ? [
                  styles.sidebar,
                  { width: sidebarWidth + insets.left, paddingLeft: insets.left, borderRightColor: theme.line },
                ]
              : styles.main
          }
        >
          <View style={styles.main}>
            {/* Kept under the search, with its scroll, and hidden from screen readers while it's covered */}
            <View
              style={styles.main}
              importantForAccessibility={isSearching ? 'no-hide-descendants' : 'auto'}
              accessibilityElementsHidden={isSearching}
            >
              {children}
            </View>
            {openRoom && searching && (
              <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.background }]}>
                <SearchScreen
                  key={searching.openedAt}
                  asked={searching.asked}
                  onClose={closeSearch}
                  onOpenRoom={openRoom.openRoom}
                />
              </View>
            )}
          </View>
          {isWide && <SidebarTabBar />}
        </View>
        {openRoom &&
          (selectedRoomId ? (
            <View style={[styles.main, { paddingRight: insets.right }]}>
              <RoomScreen
                // A plain open keeps the room as it is; one at a message starts it afresh there
                key={chosen?.place ? `${selectedRoomId}:${chosen.openedAt}` : selectedRoomId}
                roomId={selectedRoomId}
                place={chosen?.place}
                onSearch={openRoom.openSearch}
              />
            </View>
          ) : (
            <View
              style={[styles.main, styles.empty, { paddingRight: insets.right, backgroundColor: theme.chatBackground }]}
            >
              <Icon name='chatbubbles-outline' size={48} color={theme.textMuted} />
              <Text style={[styles.emptyText, { color: theme.textMuted }]}>Pick a room to read it here.</Text>
            </View>
          ))}
      </View>
    </OpenRoomContext>
  )
}

export default SplitView

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row' },
  sidebar: { borderRightWidth: StyleSheet.hairlineWidth },
  main: { flex: 1 },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  emptyText: { fontSize: 16 },
})
