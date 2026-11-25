import type { ReactNode } from 'react'
import { View } from 'react-native'

import { useAppLock } from './AppLockContext.tsx'
import LockView from './LockView.tsx'
import { useSession } from '../auth/SessionContext.tsx'
import useTheme from '../theme/useTheme.ts'

/**
 * The signed-in app, or the lock screen in its place while the open account is locked. Nothing of a locked account
 * stays mounted, so no sheet, viewer or screen reader can reach it, though unlocking starts again from the room list.
 */
const LockGate = ({ children }: { children: ReactNode }) => {
  const theme = useTheme()
  const { session } = useSession()
  const { isLocked, isUnknown } = useAppLock()

  if (isUnknown) return <View style={[{ flex: 1 }, { backgroundColor: theme.background }]} />
  if (isLocked && session) return <LockView key={session.userId} userId={session.userId} />
  return children
}

export default LockGate
