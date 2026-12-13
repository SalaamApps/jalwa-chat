import { LegendList } from '@legendapp/list/react-native'
import usePeopleNames from '@jalwa/hooks/usePeopleNames'
import useWorkspaceRooms from '@jalwa/hooks/useWorkspaceRooms'
import { RoomKind } from '@jalwa/shared/rooms'
import { useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ARCHIVE_PAGE_SIZE, type ArchiveEntry, archiveReasonOf } from '@jalwa/client/archiveEntries'
import { useSession } from '../auth/SessionContext.tsx'
import { formatShortWhen } from '../components/dateTime.ts'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import ScreenBar from '../components/ScreenBar.tsx'
import MessageText from '../room/MessageText.tsx'
import { Chip } from '../rooms/RoomFilters.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Couldn’t load the archive. Try again.')

/**
 * What messages said before they were edited, deleted, expired or went with their room, for the people who run the
 * workspace, newest first, read over HTTP as it never syncs. Kept for the organisation's retention.
 */
const ArchiveScreen = () => {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { request } = useSession()
  const { workspace } = useWorkspace()
  const { rooms } = useWorkspaceRooms({ workspaceId: workspace.id, kind: RoomKind.room })
  const { nameOf } = usePeopleNames(workspace.id)
  const [roomId, setRoomId] = useState<string | null>(null)
  const [entries, setEntries] = useState<ArchiveEntry[] | null>(null)
  const [hasOlder, setHasOlder] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Only the latest request counts, so a page for the last room chosen never lands in the next one's list
  const latestRequest = useRef(0)

  const load = useCallback(
    async (beforeId: string | null) => {
      latestRequest.current += 1
      const requestNumber = latestRequest.current
      setLoading(true)
      setError(null)
      try {
        const query = new URLSearchParams({ ...(roomId && { roomId }), ...(beforeId && { beforeId }) })
        const page = await request<{ entries: ArchiveEntry[] }>(`/workspaces/${workspace.id}/archive?${query}`)
        if (requestNumber !== latestRequest.current) return
        setEntries((previous) => (beforeId ? [...(previous ?? []), ...page.entries] : page.entries))
        setHasOlder(page.entries.length === ARCHIVE_PAGE_SIZE)
      } catch (caught) {
        if (requestNumber === latestRequest.current) setError(messageOf(caught))
      } finally {
        if (requestNumber === latestRequest.current) setLoading(false)
      }
    },
    [request, workspace.id, roomId],
  )

  useEffect(() => {
    setEntries(null)
    setHasOlder(false)
    void load(null)
  }, [load])

  const handleOpenFile = async (fileId: string) => {
    try {
      const { url } = await request<{ url: string }>(`/workspaces/${workspace.id}/archive/files/${fileId}`)
      await Linking.openURL(url)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Couldn’t open the file. Try again.')
    }
  }

  const chips = [{ id: null, name: 'Every room' }, ...rooms.map((room) => ({ id: room.room_id, name: room.name }))]

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenBar testID='archive-back' title='Message archive' onBack={router.back} />
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {chips.map((chip) => (
            <Chip
              key={chip.id ?? 'every'}
              testID={`archive-room-${chip.name}`}
              label={chip.name}
              isSelected={roomId === chip.id}
              onPress={() => {
                setRoomId(chip.id)
              }}
            />
          ))}
        </ScrollView>
      </View>
      <ErrorText message={error} />
      {error && (
        <View style={styles.retry}>
          <Button
            label='Try again'
            variant='plain'
            onPress={() => void load(entries && entries.length > 0 ? (entries.at(-1)?.id ?? null) : null)}
          />
        </View>
      )}
      <LegendList
        style={styles.list}
        data={entries ?? []}
        keyExtractor={(entry) => entry.id}
        estimatedItemSize={96}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        onEndReached={() => {
          const lastId = entries?.at(-1)?.id
          if (hasOlder && !loading && !error && lastId) void load(lastId)
        }}
        ListEmptyComponent={
          entries && (
            <Text style={[styles.empty, { color: theme.textMuted }]}>
              Nothing here. Edited and deleted messages show here.
            </Text>
          )
        }
        renderItem={({ item: entry }) => (
          <View testID={`archive-entry-${entry.id}`} style={[styles.entry, { borderBottomColor: theme.line }]}>
            <Text style={{ color: theme.textMuted }}>
              {entry.room_name} · {nameOf(entry.author_user_id)}
            </Text>
            {entry.content ? (
              <MessageText
                content={entry.content}
                color={theme.text}
                mentionColor={theme.accent}
                nameOf={nameOf}
                isSelectable
              />
            ) : (
              <Text style={{ color: theme.textMuted }}>No text</Text>
            )}
            {entry.stored_file_ids.map((fileId, index) => (
              <Pressable
                key={fileId}
                accessibilityRole='button'
                accessibilityLabel={`Open file ${index + 1} of ${nameOf(entry.author_user_id)}’s message in ${entry.room_name}`}
                hitSlop={6}
                onPress={() => void handleOpenFile(fileId)}
              >
                <Text style={[styles.file, { color: theme.accent }]}>
                  Open file{entry.stored_file_ids.length > 1 ? ` ${index + 1}` : ''}
                </Text>
              </Pressable>
            ))}
            <Text style={[styles.reason, { color: theme.textMuted }]}>
              {archiveReasonOf(entry, nameOf)} · {formatShortWhen(new Date(entry.created_at), new Date())}
            </Text>
          </View>
        )}
      />
    </View>
  )
}

export default ArchiveScreen

const styles = StyleSheet.create({
  screen: { flex: 1 },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  list: { flex: 1 },
  entry: { padding: 16, gap: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  file: { fontSize: 15, fontWeight: '600' },
  reason: { fontSize: 13 },
  empty: { padding: 24, textAlign: 'center' },
  retry: { paddingHorizontal: 16 },
})
