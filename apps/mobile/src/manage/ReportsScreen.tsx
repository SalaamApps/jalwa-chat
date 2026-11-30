import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useSession } from '../auth/SessionContext.tsx'
import { formatShortWhen } from '../components/dateTime.ts'
import ErrorText from '../components/ErrorText.tsx'
import ScreenBar from '../components/ScreenBar.tsx'
import useTheme from '../theme/useTheme.ts'
import { useWorkspace } from '../workspace/WorkspaceContext.tsx'

// As GET /organisations/:id/reports gives them, newest first, with names, as the owner's phone may hold no rows of them
type Report = {
  id: string
  content: string
  note: string | null
  created_at: string
  room_name: string
  workspace_name: string
  reporter_name: string | null
  reported_name: string | null
}

/**
 * Reported messages about the people who run a workspace, for the organisation's owners: a member's report about an
 * admin's message goes to the owners, who are above them. A message about anyone else goes to the workspace's admins.
 */
const ReportsScreen = () => {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { request } = useSession()
  const { workspace } = useWorkspace()
  const [reports, setReports] = useState<Report[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useFocusEffect(
    useCallback(() => {
      const load = async () => {
        try {
          const result = await request<{ reports: Report[] }>(`/organisations/${workspace.organisationId}/reports`)
          setReports(result.reports)
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : 'Couldn’t load the reports. Try again.')
        }
      }
      void load()
    }, [request, workspace.organisationId]),
  )

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenBar testID='reports-back' title='Reported messages' onBack={router.back} />
      <ErrorText message={error} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}>
        {reports?.map((report) => (
          <View key={report.id} style={[styles.report, { borderBottomColor: theme.line }]}>
            <Text style={{ color: theme.textMuted }}>
              {report.reporter_name ?? 'Someone'} reported {report.reported_name ?? 'someone'} in {report.room_name},{' '}
              {report.workspace_name} · {formatShortWhen(new Date(report.created_at), new Date())}
            </Text>
            <Text style={[styles.content, { color: theme.text }]}>{report.content}</Text>
            {report.note && <Text style={{ color: theme.text }}>“{report.note}”</Text>}
          </View>
        ))}
        {reports?.length === 0 && (
          <Text style={[styles.empty, { color: theme.textMuted }]}>No messages have been reported.</Text>
        )}
      </ScrollView>
    </View>
  )
}

export default ReportsScreen

const styles = StyleSheet.create({
  screen: { flex: 1 },
  report: { padding: 16, gap: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  content: { fontSize: 16 },
  empty: { padding: 24, textAlign: 'center' },
})
