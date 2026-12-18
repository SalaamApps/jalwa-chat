import countUnsentChanges from '@jalwa/client/countUnsentChanges'
import { usePowerSync } from '@powersync/react'
import { useCallback, useState } from 'react'

import { useSession } from '../auth/SessionContext.tsx'

/**
 * Signs out, which deletes the account's data in this browser. Changes not sent yet would go with it, so it asks
 * first while any wait. Pair it with SignOutDialog.
 */
const useSignOut = () => {
  const db = usePowerSync()
  const { signOut } = useSession()
  const [isConfirming, setIsConfirming] = useState(false)

  const signOutNow = useCallback(async () => {
    setIsConfirming(false)
    await signOut()
  }, [signOut])

  const requestSignOut = useCallback(async () => {
    try {
      const count = await countUnsentChanges(db)
      if (count === 0) {
        await signOut()
        return
      }
    } catch (error) {
      // Unsure whether anything waits, so ask
      console.error('[SESSION] Could not count the changes waiting to be sent', error)
    }
    setIsConfirming(true)
  }, [db, signOut])

  return { isConfirming, setIsConfirming, requestSignOut, signOutNow }
}

export default useSignOut
