import useActor from '@jalwa/hooks/useActor'
import useIsManagedAccount from '@jalwa/hooks/useIsManagedAccount'
import useMembershipKey from '@jalwa/hooks/useMembershipKey'
import useUserProfile from '@jalwa/hooks/useUserProfile'
import { type ReactNode, useEffect, useRef } from 'react'

import NameScreen from './NameScreen.tsx'
import StartScreen from './StartScreen.tsx'
import startStepOf from './startStepOf.ts'
import { useSession } from '../auth/SessionContext.tsx'

type Props = {
  userId: string
  children: ReactNode
}

// Shows the step someone is at before the app itself. Built from synced rows, so it works offline after the first sync
const StartGate = ({ userId, children }: Props) => {
  const { reloadMe } = useSession()
  const profile = useUserProfile(userId)
  const managed = useIsManagedAccount(userId)
  const actor = useActor(userId)

  // Names of organisations and workspaces never sync, so ask for them again when the memberships change, such as on
  // joining a workspace. The session already asked once at launch
  const membershipKey = useMembershipKey(userId)
  const lastMembershipKey = useRef(membershipKey)
  useEffect(() => {
    if (membershipKey === lastMembershipKey.current) return
    lastMembershipKey.current = membershipKey
    void reloadMe()
  }, [membershipKey, reloadMe])

  const step = startStepOf({
    loading: profile.isLoading || managed.isLoading,
    name: profile.profile?.name,
    isManaged: managed.isManaged,
    workspaceCount: actor.workspaces.size,
  })

  if (step === 'loading') return null
  if (step === 'name') return <NameScreen />
  if (step === 'start') return <StartScreen />
  return children
}

export default StartGate
