import { PowerSyncContext } from '@powersync/react'
import type { PowerSyncDatabase } from '@powersync/web'
import { Outlet, useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

import { useSession } from '../auth/SessionContext.tsx'
import { TypingProvider } from '../data/TypingContext.tsx'
import createDatabase from '../powersync/createDatabase.ts'
import LoadingScreen from './LoadingScreen.tsx'

// The pages for someone signed in: their database open and syncing, and the typing hub connected
const AppGate = () => {
  const { token, me } = useSession()
  const router = useRouter()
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

  // Signed out here or in another tab: the route's check sends them to sign in
  useEffect(() => {
    if (!token) void router.invalidate()
  }, [token, router])

  if (!token || !me || !db) return <LoadingScreen />

  return (
    <PowerSyncContext value={db}>
      <TypingProvider>
        <Outlet />
      </TypingProvider>
    </PowerSyncContext>
  )
}

export default AppGate
