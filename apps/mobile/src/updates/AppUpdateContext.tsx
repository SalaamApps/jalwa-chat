import * as Updates from 'expo-updates'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { AppState } from 'react-native'

import restartToUpdate from './restartToUpdate.ts'
import updateStatusOf, { type UpdateStatus } from './updateStatusOf.ts'

// How often an open app asks for an update, on opening and on coming back to it
const CHECK_EVERY_MS = 60 * 60 * 1000 // an hour

// What the last check someone asked for found, for Settings
export type CheckResult = 'up-to-date' | 'failed' | null

type AppUpdate = {
  isEnabled: boolean
  status: UpdateStatus
  // Closed for the update that is ready, so another one shows again
  isNoticeDismissed: boolean
  isChecking: boolean
  checkResult: CheckResult
  check: () => Promise<void>
  restart: () => Promise<boolean>
  dismissNotice: () => void
}

const AppUpdateContext = createContext<AppUpdate | null>(null)

// Asks the server for an update and downloads it at once, on any connection, so a restart is all that's left
const checkAndDownload = async () => {
  const check = await Updates.checkForUpdateAsync()
  if (!check.isAvailable && !check.isRollBackToEmbedded) return false

  await Updates.fetchUpdateAsync()
  return true
}

/**
 * Keeps the app's code up to date while someone is signed in: asks for an update on opening and on coming back to the
 * app, at most hourly, and downloads one it finds. The update is used from the next launch, or now if they restart.
 */
export const AppUpdateProvider = ({ children }: { children: ReactNode }) => {
  const { isUpdatePending, downloadedUpdate, isChecking, isDownloading } = Updates.useUpdates()
  const [dismissedUpdateId, setDismissedUpdateId] = useState<string | null>(null)
  const [checkResult, setCheckResult] = useState<CheckResult>(null)
  const lastCheckAt = useRef(0)
  const inFlight = useRef<Promise<boolean> | null>(null)
  const status = updateStatusOf({ isUpdatePending, downloadedUpdate })
  // A rollback has no update id of its own
  const readyUpdateId = status === 'none' ? null : (downloadedUpdate?.updateId ?? 'rollback')

  const checkOnce = useCallback(() => {
    lastCheckAt.current = Date.now()
    inFlight.current ??= checkAndDownload().finally(() => {
      inFlight.current = null
    })
    return inFlight.current
  }, [])

  useEffect(() => {
    if (!Updates.isEnabled) return

    const checkIfDue = () => {
      if (Date.now() - lastCheckAt.current < CHECK_EVERY_MS) return
      checkOnce().catch((error: unknown) => {
        console.warn('[UPDATES] Could not check for an update', error)
      })
    }

    checkIfDue()
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkIfDue()
    })
    return () => {
      subscription.remove()
    }
  }, [checkOnce])

  const check = useCallback(async () => {
    setCheckResult(null)
    try {
      const isFound = await checkOnce()
      setCheckResult(isFound ? null : 'up-to-date')
    } catch (error) {
      console.warn('[UPDATES] Could not check for an update', error)
      setCheckResult('failed')
    }
  }, [checkOnce])

  const dismissNotice = useCallback(() => {
    setDismissedUpdateId(readyUpdateId)
  }, [readyUpdateId])

  const value = useMemo(
    () => ({
      isEnabled: Updates.isEnabled,
      status,
      isNoticeDismissed: readyUpdateId !== null && readyUpdateId === dismissedUpdateId,
      isChecking: isChecking || isDownloading,
      checkResult,
      check,
      restart: restartToUpdate,
      dismissNotice,
    }),
    [status, readyUpdateId, dismissedUpdateId, isChecking, isDownloading, checkResult, check, dismissNotice],
  )

  return <AppUpdateContext.Provider value={value}>{children}</AppUpdateContext.Provider>
}

export const useAppUpdate = () => {
  const appUpdate = useContext(AppUpdateContext)
  if (!appUpdate) throw new Error('useAppUpdate needs an AppUpdateProvider')
  return appUpdate
}
