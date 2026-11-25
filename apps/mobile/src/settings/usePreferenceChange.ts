import updatePreferences, { type UpdatePreferencesPayload } from '@jalwa/client/writes/updatePreferences'
import useClientDatabase from '@jalwa/hooks/useClientDatabase'
import { useCallback } from 'react'

import { useSession } from '../auth/SessionContext.tsx'

/** Changes one or a few of the person's preferences, written to the phone first and synced to their other devices. */
const usePreferenceChange = () => {
  const db = useClientDatabase()
  const { session } = useSession()
  const userId = session?.userId ?? ''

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
