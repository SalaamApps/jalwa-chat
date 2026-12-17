import useActor from '@jalwa/hooks/useActor'
import useIsManagedAccount from '@jalwa/hooks/useIsManagedAccount'
import useMembershipKey from '@jalwa/hooks/useMembershipKey'
import useUserProfile from '@jalwa/hooks/useUserProfile'
import * as SecureStore from 'expo-secure-store'
import { type ReactNode, useEffect, useRef, useState } from 'react'

import KeepAccountScreen from './KeepAccountScreen.tsx'
import NameScreen from './NameScreen.tsx'
import PasswordScreen from './PasswordScreen.tsx'
import SafetyScreen from './SafetyScreen.tsx'
import safetyKeyOf from './safetyReminder.ts'
import StartScreen from './StartScreen.tsx'
import startStepOf from './startStepOf.ts'
import { useSession } from '../auth/SessionContext.tsx'

type Props = {
  userId: string
  children: ReactNode
}

// Shows the step someone is at before the app itself. Built from synced rows, so it works offline after the first sync
const StartGate = ({ userId, children }: Props) => {
  const { me, reloadMe } = useSession()
  const profile = useUserProfile(userId)
  const managed = useIsManagedAccount(userId)
  const actor = useActor(userId)
  // The layout makes a new gate for each account, so this never holds another account's answer
  const [hasSeenSafety, setHasSeenSafety] = useState<boolean>()

  useEffect(() => {
    const readSafety = async () => {
      try {
        setHasSeenSafety((await SecureStore.getItemAsync(safetyKeyOf(userId))) === 'true')
      } catch (error) {
        console.warn('[START] Could not read whether the safety reminder was seen', error)
        setHasSeenSafety(false)
      }
    }
    void readSafety()
  }, [userId])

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
    hasSeenSafety,
    workspaceCount: actor.workspaces.size,
  })

  const handleSafetyDone = () => {
    setHasSeenSafety(true)
  }

  const ownMe = me?.user.id === userId ? me.user : null
  if (ownMe?.deletionDueAt) return <KeepAccountScreen deletionDueAt={ownMe.deletionDueAt} />
  if (ownMe?.mustChangePassword) return <PasswordScreen />
  if (step === 'loading') return null
  if (step === 'name') return <NameScreen />
  if (step === 'safety') return <SafetyScreen userId={userId} onDone={handleSafetyDone} />
  if (step === 'start') return <StartScreen />
  return children
}

export default StartGate
