import activityWordsOf, { ACTIVITY_PAGE_SIZE, type ActivityEvent } from '@jalwa/client/activityWordsOf'
import { formatShortWhen } from '@jalwa/client/dateTime'
import { LegendList } from '@legendapp/list/react-native'
import { useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import ScreenBar from '../components/ScreenBar.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Couldn’t load the activity. Try again.'

/**
 * The activity log for the workspace's admins, as on the web: who invited, removed, suspended or changed whom, and
 * when, newest first, read over HTTP a page at a time as it never syncs.
 */
const ActivityScreen = () => {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { request } = useSession()
  const { workspace } = useWorkspace()
  const [events, setEvents] = useState<ActivityEvent[] | null>(null)
  const [hasOlder, setHasOlder] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Only the latest request counts, so a page for the last workspace never lands in the next one's list
  const latestRequest = useRef(0)

  const load = useCallback(
    async (beforeId: string | null) => {
      latestRequest.current += 1
      const requestNumber = latestRequest.current
      setLoading(true)
      setError(null)
      try {
        const query = beforeId ? `?${new URLSearchParams({ beforeId })}` : ''
        const page = await request<{ events: ActivityEvent[] }>(`/workspaces/${workspace.id}/activity${query}`)
        if (requestNumber !== latestRequest.current) return
        setEvents((previous) => (beforeId ? [...(previous ?? []), ...page.events] : page.events))
        setHasOlder(page.events.length === ACTIVITY_PAGE_SIZE)
      } catch (caught) {
        if (requestNumber === latestRequest.current) setError(messageOf(caught))
      } finally {
        if (requestNumber === latestRequest.current) setLoading(false)
      }
    },
    [request, workspace.id],
  )

  useEffect(() => {
    setEvents(null)
    setHasOlder(false)
    void load(null)
  }, [load])

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenBar testID='activity-back' title='Activity' onBack={router.back} />
      <ErrorText message={error} />
      {error && (
        <View style={styles.retry}>
          <Button label='Try again' variant='plain' onPress={() => void load(events?.at(-1)?.id ?? null)} />
        </View>
      )}
      <LegendList
        style={styles.list}
        data={events ?? []}
        keyExtractor={(event) => event.id}
        estimatedItemSize={64}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        onEndReached={() => {
          const lastId = events?.at(-1)?.id
          if (hasOlder && !loading && !error && lastId) void load(lastId)
        }}
        ListEmptyComponent={
          events && <Text style={[styles.empty, { color: theme.textMuted }]}>Nothing has happened yet.</Text>
        }
        renderItem={({ item: event }) => (
          <View testID={`activity-${event.id}`} style={[styles.event, { borderBottomColor: theme.line }]}>
            <Text style={{ color: theme.text }}>{activityWordsOf(event)}</Text>
            <Text style={[styles.when, { color: theme.textMuted }]}>
              {formatShortWhen(new Date(event.created_at), new Date())}
            </Text>
          </View>
        )}
      />
    </View>
  )
}

export default ActivityScreen

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { flex: 1 },
  event: { paddingHorizontal: 16, paddingVertical: 12, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  when: { fontSize: 13 },
  empty: { padding: 24, textAlign: 'center' },
  retry: { paddingHorizontal: 16 },
})
