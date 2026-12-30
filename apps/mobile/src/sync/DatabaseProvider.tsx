import createConnector from '@jalwa/client/createConnector'
import { PowerSyncContext, useStatus } from '@powersync/react'
import type { PowerSyncDatabase } from '@powersync/react-native'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

import { closeAccountDatabase, openAccountDatabase } from './accountDatabases.ts'
import firstSyncOf from './firstSyncOf.ts'
import FirstSyncScreen from './FirstSyncScreen.tsx'
import reportSyncProblems from './reportSyncProblems.ts'
import { claimScreenSync, connectScreenSync, releaseScreenSync, restartScreenSync } from './screenSync.ts'
import timeFirstSync from './timeFirstSync.ts'
import { useSession } from '../auth/SessionContext.tsx'
import { registerDevices } from '../notifications/deviceRegistration.ts'

// Long enough away for the phone to have suspended the app, whose stream may then have died without an error
const RESTART_AFTER_BACKGROUND_MS = 10 * 1000 // 10 s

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
  const { session, accounts, request } = useSession()
  const latestAccounts = useRef(accounts)
  latestAccounts.current = accounts
  const [db, setDb] = useState<PowerSyncDatabase | null>(null)
  const [failed, setFailed] = useState(false)
  const userId = session?.userId

  useEffect(() => {
    if (!userId) return

    let cancelled = false
    let stopTiming: (() => void) | undefined
    let stopReporting: (() => void) | undefined
    claimScreenSync(userId)
    const connector = createConnector(request)
    const start = async () => {
      // Asked for while the database opens rather than after; a failure is asked again when connecting
      connector.fetchCredentials().catch(() => undefined)
      const database = await openAccountDatabase(userId)
      if (cancelled) return

      stopTiming = timeFirstSync(database, (ms) => {
        void registerDevices(latestAccounts.current, { firstSync: { userId, ms } })
      })
      stopReporting = reportSyncProblems(database, userId)
      connectScreenSync(userId, { db: database, connector })
      setDb(database)
    }
    start().catch((error: unknown) => {
      console.error('[SYNC] Could not open the database', error)
      if (!cancelled) setFailed(true)
    })

    // Back from the background, as on tapping a notification: a fresh stream at once
    let backgroundAt: number | null = null
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'background') backgroundAt = Date.now()
      if (state !== 'active' || backgroundAt === null) return
      if (Date.now() - backgroundAt >= RESTART_AFTER_BACKGROUND_MS) restartScreenSync(userId)
      backgroundAt = null
    })

    return () => {
      cancelled = true
      appState.remove()
      releaseScreenSync(userId)
      stopTiming?.()
      stopReporting?.()
      setDb(null)
      setFailed(false)
      void closeAccountDatabase(userId)
    }
  }, [userId, request])

  // Opening takes a moment on every launch, too short for the first sync's screen, which says it happens once
  if (failed) return <FirstSyncScreen fraction={null} problem='open' />
  if (!db) return null

  return (
    <PowerSyncContext value={db}>
      <FirstSyncGate>{children}</FirstSyncGate>
    </PowerSyncContext>
  )
}

export default DatabaseProvider
