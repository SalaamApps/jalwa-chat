import createConnector from '@jalwa/client/createConnector'
import { PowerSyncContext, useStatus } from '@powersync/react'
import type { PowerSyncDatabase } from '@powersync/react-native'
import { type ReactNode, useEffect, useState } from 'react'

import { closeAccountDatabase, openAccountDatabase } from './accountDatabases.ts'
import firstSyncOf from './firstSyncOf.ts'
import FirstSyncScreen from './FirstSyncScreen.tsx'
import { useSession } from '../auth/SessionContext.tsx'

// Shows the first sync's progress until the room list is on the phone, then the app
const FirstSyncGate = ({ children }: { children: ReactNode }) => {
  const firstSync = firstSyncOf(useStatus())
  if (!firstSync.ready) {
    return <FirstSyncScreen fraction={firstSync.fraction} problem={firstSync.failing ? 'download' : null} />
  }

  return children
}

/**
 * Opens the signed-in account's database on the phone, keeps it syncing, and gives it to the shared hooks. The data
 * stays on the phone between launches, so a later launch opens straight away, even offline.
 */
const DatabaseProvider = ({ children }: { children: ReactNode }) => {
  const { session, request } = useSession()
  const [db, setDb] = useState<PowerSyncDatabase | null>(null)
  const [failed, setFailed] = useState(false)
  const userId = session?.userId

  useEffect(() => {
    if (!userId) return

    let cancelled = false
    const start = async () => {
      const database = await openAccountDatabase(userId)
      if (cancelled) return

      void database.connect(createConnector(request))
      setDb(database)
    }
    start().catch((error: unknown) => {
      console.error('[SYNC] Could not open the database', error)
      if (!cancelled) setFailed(true)
    })

    return () => {
      cancelled = true
      setDb(null)
      setFailed(false)
      void closeAccountDatabase(userId)
    }
  }, [userId, request])

  if (!db) return <FirstSyncScreen fraction={null} problem={failed ? 'open' : null} />

  return (
    <PowerSyncContext value={db}>
      <FirstSyncGate>{children}</FirstSyncGate>
    </PowerSyncContext>
  )
}

export default DatabaseProvider
