import type { ReactNode } from 'react'

import { useSession } from '../auth/SessionContext.tsx'
import KeepAccountScreen from './KeepAccountScreen.tsx'
import PasswordScreen from './PasswordScreen.tsx'

/**
 * Before the account's database opens, a step the backend asks for first: keeping an account they asked to delete, or
 * choosing a password in place of a sign-in slip's. The backend refuses syncing until it's taken, so it can't wait for
 * the first sync. It comes from `GET /me`, which needs the server.
 */
const PendingStepGate = ({ userId, children }: { userId: string; children: ReactNode }) => {
  const { me } = useSession()
  const ownMe = me?.user.id === userId ? me.user : null

  if (ownMe?.deletionDueAt) return <KeepAccountScreen deletionDueAt={ownMe.deletionDueAt} />
  if (ownMe?.mustChangePassword) return <PasswordScreen />
  return children
}

export default PendingStepGate
