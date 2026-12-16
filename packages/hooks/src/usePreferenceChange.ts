import updatePreferences, { type UpdatePreferencesPayload } from '@jalwa/client/writes/updatePreferences'
import { useCallback } from 'react'

import useClientDatabase from './useClientDatabase.ts'

/** Changes one or a few of the person's preferences, written to the device first and synced to their other devices. */
const usePreferenceChange = (userId: string) => {
  const db = useClientDatabase()

  return useCallback(
    (change: Partial<UpdatePreferencesPayload>) => {
      updatePreferences(db, userId, change).catch((error: unknown) => {
        console.error('[SETTINGS] Could not change the preference', error)
      })
    },
    [db, userId],
  )
}

export default usePreferenceChange
