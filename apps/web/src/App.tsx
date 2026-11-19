import { PowerSyncContext } from '@powersync/react'
import type { PowerSyncDatabase } from '@powersync/web'
import { useEffect, useState } from 'react'

import { useSession } from './auth/SessionContext.tsx'
import createDatabase from './powersync/createDatabase.ts'
import Shell from './screens/Shell.tsx'
import SignInScreen from './screens/SignInScreen.tsx'

const App = () => {
  const { token, me } = useSession()
  const userId = me?.user.id
  const [db, setDb] = useState<PowerSyncDatabase | null>(null)

  useEffect(() => {
    if (!userId) return
    const database = createDatabase(userId)
    setDb(database)
    return () => {
      setDb(null)
      void database.close()
    }
  }, [userId])

  if (!token) return <SignInScreen />
  if (!me || !db) return <p className='p-6 text-zinc-600'>Loading…</p>

  return (
    <PowerSyncContext value={db}>
      <Shell me={me} />
    </PowerSyncContext>
  )
}

export default App
