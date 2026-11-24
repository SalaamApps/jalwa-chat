import useActor from '@jalwa/hooks/useActor'
import useIsManagedAccount from '@jalwa/hooks/useIsManagedAccount'
import useMembershipKey from '@jalwa/hooks/useMembershipKey'
import useUserProfile from '@jalwa/hooks/useUserProfile'
import { type ReactNode, useEffect } from 'react'

import NameScreen from './NameScreen.tsx'
import StartScreen from './StartScreen.tsx'
import { useSession } from '../auth/SessionContext.tsx'

type Props = {
  userId: string
  children: ReactNode
}

/**
 * What someone sees before the app itself: their name if their account has none, then their invites while they are
 * in no workspace. Built from synced rows, so it works offline once the first sync is done.
 */
const StartGate = ({ userId, children }: Props) => {
  const { reloadMe } = useSession()
  const { profile, isLoading } = useUserProfile(userId)
  // A managed account's organisation sets its name, so the account itself is never asked
  const isManaged = useIsManagedAccount(userId)
  const actor = useActor(userId)

  // Names of organisations and workspaces never sync, so ask for them again whenever the memberships change
  const membershipKey = useMembershipKey(userId)
  useEffect(() => {
    if (membershipKey) void reloadMe()
  }, [membershipKey, reloadMe])

  if (isLoading) return null
  if (!profile?.name && !isManaged) return <NameScreen />
  if (actor.workspaces.size === 0) return <StartScreen />

  return children
}

export default StartGate
