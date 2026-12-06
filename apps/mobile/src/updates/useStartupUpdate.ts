import * as Updates from 'expo-updates'
import { useEffect, useState } from 'react'

import restartToUpdate from './restartToUpdate.ts'

// The longest a first launch waits for an update before opening on the code it was installed with
const STARTUP_UPDATE_BUDGET_MS = 15 * 1000 // 15 seconds

const waitFor = (ms: number) =>
  new Promise<false>((resolve) => {
    setTimeout(() => {
      resolve(false)
    }, ms)
  })

const fetchNewUpdate = async () => {
  const check = await Updates.checkForUpdateAsync()
  if (!check.isAvailable) return false

  const fetched = await Updates.fetchUpdateAsync()
  return fetched.isNew
}

/**
 * Someone who has just installed the app gets the newest update before they see anything, rather than signing in and
 * being asked to restart. While nobody is signed in and the app runs the code it was installed with, this keeps the
 * splash screen up, fetches an update if there is one, and restarts on it. False until that is done or given up on.
 *
 * `shouldWait` is null until the stored session is read.
 */
const useStartupUpdate = (shouldWait: boolean | null) => {
  const [isDone, setDone] = useState(false)

  useEffect(() => {
    if (shouldWait === null || isDone) return
    if (!shouldWait || !Updates.isEnabled || !Updates.isEmbeddedLaunch) {
      setDone(true)
      return
    }

    const run = async () => {
      // One still downloading when time runs out is used from the next launch
      const isNew = await Promise.race([fetchNewUpdate(), waitFor(STARTUP_UPDATE_BUDGET_MS)]).catch(
        (error: unknown) => {
          console.warn('[UPDATES] Could not fetch an update on first launch', error)
          return false
        },
      )
      // The app reloads on the update, so nothing is shown in between
      if (isNew && (await restartToUpdate())) return
      setDone(true)
    }
    void run()
  }, [shouldWait, isDone])

  return isDone
}

export default useStartupUpdate
