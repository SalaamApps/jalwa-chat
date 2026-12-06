import * as Updates from 'expo-updates'
import { useEffect, useState } from 'react'

import restartToUpdate from './restartToUpdate.ts'
import waitForStartupUpdate from './waitForStartupUpdate.ts'

// The longest a first launch waits for an update before opening on the code it was installed with
const STARTUP_UPDATE_BUDGET_MS = 10 * 1000 // 10 seconds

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
      const isNew = await waitForStartupUpdate(Updates, STARTUP_UPDATE_BUDGET_MS)
      // The app reloads on the update, so nothing is shown in between
      if (isNew && (await restartToUpdate())) return
      setDone(true)
    }
    void run()
  }, [shouldWait, isDone])

  return isDone
}

export default useStartupUpdate
