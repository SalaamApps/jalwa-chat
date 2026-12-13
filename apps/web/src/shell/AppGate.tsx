import { PowerSyncContext } from '@powersync/react'
import type { PowerSyncDatabase } from '@powersync/web'
import { Outlet, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

import { useSession } from '../auth/SessionContext.tsx'
import { TypingProvider } from '../data/TypingContext.tsx'
import createDatabase from '../powersync/createDatabase.ts'
import LoadingScreen from './LoadingScreen.tsx'

// The pages for someone signed in: their database open and syncing, and the typing hub connected
const AppGate = () => {
  const { token, me, setClearLocalData } = useSession()
  const navigate = useNavigate()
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

  useEffect(() => {
    if (!db) return
    // Closed already when this tab signed out a moment ago, its session ending under a request in flight
    setClearLocalData(async () => {
      if (!db.closed) await db.disconnectAndClear()
    })
    return () => {
      setClearLocalData(null)
    }
  }, [db, setClearLocalData])

  // Signed out here or in another tab. Whoever signs in next starts afresh, not on this person's page
  useEffect(() => {
    if (!token) void navigate({ to: '/sign-in', replace: true })
  }, [token, navigate])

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
