import { Stack } from 'expo-router'

import { useSession } from '../../auth/SessionContext.tsx'
import StartGate from '../../start/StartGate.tsx'
import DatabaseProvider from '../../sync/DatabaseProvider.tsx'

// Every signed-in screen reads the account's database on the phone, which this opens and keeps syncing
const SignedInLayout = () => {
  const { session } = useSession()
  if (!session) return null

  return (
    <DatabaseProvider>
      <StartGate userId={session.userId}>
        <Stack screenOptions={{ headerShown: false }} />
      </StartGate>
    </DatabaseProvider>
  )
}

export default SignedInLayout
