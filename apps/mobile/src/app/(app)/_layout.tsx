import { Stack } from 'expo-router'

import DatabaseProvider from '../../sync/DatabaseProvider.tsx'

// Every signed-in screen reads the account's database on the phone, which this opens and keeps syncing
const SignedInLayout = () => (
  <DatabaseProvider>
    <Stack screenOptions={{ headerShown: false }} />
  </DatabaseProvider>
)

export default SignedInLayout
