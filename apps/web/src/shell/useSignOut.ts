import { usePowerSync } from '@powersync/react'
import { useCallback, useState } from 'react'

import { useSession } from '../auth/SessionContext.tsx'

/**
 * Signs out and deletes the account's copy on this computer, as classroom laptops are shared. Changes not sent yet
 * would go with it, so it asks first while any wait.
 */
const useSignOut = () => {
  const db = usePowerSync()
  const { signOut } = useSession()
  const [isConfirming, setIsConfirming] = useState(false)

  const signOutNow = useCallback(async () => {
    setIsConfirming(false)
    await db.disconnectAndClear()
    await signOut()
  }, [db, signOut])

  const requestSignOut = useCallback(async () => {
    const { count } = await db.getUploadQueueStats()
    if (count > 0) setIsConfirming(true)
    else await signOutNow()
  }, [db, signOutNow])

  return { isConfirming, setIsConfirming, requestSignOut, signOutNow }
}

export default useSignOut
