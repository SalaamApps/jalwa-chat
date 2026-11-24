import usePendingInvites from '@jalwa/hooks/usePendingInvites'
import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import CreateOrganisation from './CreateOrganisation.tsx'
import inviteSummary from './inviteSummary.ts'
import useAction from '../api/useAction.ts'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import ErrorText from '../components/ErrorText.tsx'
import FormScreen from '../components/FormScreen.tsx'
import useSignOut from '../sync/useSignOut.ts'
import useTheme from '../theme/useTheme.ts'

// For someone in no workspace yet: the invites waiting for them, or a new organisation where the server allows one
const StartScreen = () => {
  const theme = useTheme()
  const { me, request, reloadMe } = useSession()
  const signOut = useSignOut()
  const { invites } = usePendingInvites()
  const { run, busy, error } = useAction()
  const [creating, setCreating] = useState(false)
  const [joining, setJoining] = useState<string | null>(null)

  // Whether this server allows a new organisation comes from /me, which may have failed on a weak connection at launch
  useEffect(() => {
    if (!me) void reloadMe()
  }, [me, reloadMe])

  // The new membership syncs, and the gate moves on to the app by itself
  const handleJoin = (inviteId: string) => {
    setJoining(inviteId)
    void run(async () => {
      await request(`/invites/${inviteId}/accept`, { method: 'POST' })
    })
  }

  if (creating) {
    return (
      <FormScreen
        titleTestID='organisation-title'
        title='Start an organisation'
        lede="You'll be its owner, and can invite everyone else."
      >
        <CreateOrganisation
          onCancel={() => {
            setCreating(false)
          }}
        />
      </FormScreen>
    )
  }

  const now = new Date()
  const email = me?.user.email

  return (
    <FormScreen
      titleTestID='start-title'
      title='Welcome to Jalwa'
      lede={
        invites.length > 0
          ? 'You have been invited to join:'
          : `You're not in any workspace yet. Ask your school to invite ${email ?? 'you'}, and the invite will show up here.`
      }
    >
      {invites.map((invite) => (
        <View key={invite.id} style={[styles.invite, { backgroundColor: theme.surface }]}>
          <Text style={[styles.inviteName, { color: theme.text }]}>
            {invite.workspace_name} at {invite.organisation_name}
          </Text>
          <Text style={[styles.inviteSummary, { color: theme.textMuted }]}>{inviteSummary(invite, now)}</Text>
          <Button
            testID={`invite-join-${invite.workspace_name}`}
            label='Join'
            busy={busy && joining === invite.id}
            disabled={busy}
            onPress={() => {
              handleJoin(invite.id)
            }}
          />
        </View>
      ))}
      <ErrorText message={error} />
      {me?.canCreateOrganisation && (
        <Button
          testID='start-create-organisation'
          label='Start a new organisation'
          variant={invites.length > 0 ? 'plain' : 'primary'}
          onPress={() => {
            setCreating(true)
          }}
        />
      )}
      <Button testID='start-sign-out' label='Sign out' variant='plain' onPress={() => void signOut()} />
    </FormScreen>
  )
}

export default StartScreen

const styles = StyleSheet.create({
  invite: { borderRadius: 14, padding: 16, gap: 6 },
  inviteName: { fontSize: 17, fontWeight: '600' },
  inviteSummary: { fontSize: 15, marginBottom: 8 },
})
