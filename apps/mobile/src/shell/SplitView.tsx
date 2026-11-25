import { useRouter } from 'expo-router'
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react'
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import SidebarTabBar from './SidebarTabBar.tsx'
import useIsWide from './useIsWide.ts'
import Icon from '../components/Icon.tsx'
import RoomScreen from '../room/RoomScreen.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

const SIDEBAR_MAX_WIDTH = 360
// On a small open foldable the room still needs most of the width
const SIDEBAR_MAX_SHARE = 0.4

type OpenRoom = { selectedRoomId: string | null; openRoom: (roomId: string) => void }

const OpenRoomContext = createContext<OpenRoom | null>(null)

/** Opens a room beside the list on a wide screen, or as its own screen on a phone. */
export const useOpenRoom = () => {
  const router = useRouter()
  const split = useContext(OpenRoomContext)

  return useCallback(
    (roomId: string) => {
      if (split) split.openRoom(roomId)
      else router.push({ pathname: '/room/[roomId]', params: { roomId } })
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
  const [chosen, setChosen] = useState<{ workspaceId: string; roomId: string } | null>(null)
  // A switch of workspace closes the room, which is no longer this list's to show
  if (chosen && chosen.workspaceId !== workspace.id) setChosen(null)
  const selectedRoomId = chosen?.workspaceId === workspace.id ? chosen.roomId : null
  const openRoom = useMemo(
    () =>
      isWide
        ? {
            selectedRoomId,
            openRoom: (roomId: string) => {
              setChosen({ workspaceId: workspace.id, roomId })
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
          <View style={styles.main}>{children}</View>
          {isWide && <SidebarTabBar />}
        </View>
        {isWide &&
          (selectedRoomId ? (
            <View style={[styles.main, { paddingRight: insets.right }]}>
              <RoomScreen key={selectedRoomId} roomId={selectedRoomId} />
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
