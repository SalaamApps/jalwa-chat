import usePendingInvites from '@jalwa/hooks/usePendingInvites'
import { useEffect, useState } from 'react'

import CreateOrganisation from './CreateOrganisation.tsx'
import InviteCard from './InviteCard.tsx'
import { useSession } from '../auth/SessionContext.tsx'
import Button from '../components/Button.tsx'
import FormScreen from '../components/FormScreen.tsx'
import useSignOut from '../sync/useSignOut.ts'

// For someone in no workspace yet: the invites waiting for them, or a new organisation where the server allows one
const StartScreen = () => {
  const { me, reloadMe } = useSession()
  const signOut = useSignOut()
  const { invites } = usePendingInvites()
  const [creating, setCreating] = useState(false)

  // Whether this server allows a new organisation comes from /me, which may have failed on a weak connection at launch
  useEffect(() => {
    if (!me) void reloadMe()
  }, [me, reloadMe])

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
          : `You're not in any workspace yet. Ask your organisation to invite ${email ?? 'you'}, and the invite will show up here.`
      }
    >
      {invites.map((invite) => (
        <InviteCard key={invite.id} invite={invite} now={now} />
      ))}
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
