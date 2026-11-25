import type usePendingInvites from '@jalwa/hooks/usePendingInvites'
import { StyleSheet, Text, View } from 'react-native'

import inviteSummary from './inviteSummary.ts'
import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import useTheme from '../theme/useTheme.ts'

type Invite = ReturnType<typeof usePendingInvites>['invites'][number]

// An invite waiting for the person, with who sent it, and Join. The new membership syncs, and the app moves on by itself
const InviteCard = ({ invite, now }: { invite: Invite; now: Date }) => {
  const theme = useTheme()
  const { request } = useSession()
  const { run, busy, error } = useAction()

  return (
    <View style={[styles.invite, { backgroundColor: theme.surface }]}>
      <Text style={[styles.name, { color: theme.text }]}>
        {invite.workspace_name} at {invite.organisation_name}
      </Text>
      <Text style={[styles.summary, { color: theme.textMuted }]}>{inviteSummary(invite, now)}</Text>
      <Button
        testID={`invite-join-${invite.workspace_name}`}
        label='Join'
        busy={busy}
        onPress={() => {
          void run(async () => {
            await request(`/invites/${invite.id}/accept`, { method: 'POST' })
          })
        }}
      />
      <ErrorText message={error} />
    </View>
  )
}

export default InviteCard

const styles = StyleSheet.create({
  invite: { borderRadius: 14, padding: 16, gap: 6 },
  name: { fontSize: 17, fontWeight: '600' },
  summary: { fontSize: 15, marginBottom: 8 },
})
