import countUnsentChanges from '@jalwa/client/countUnsentChanges'
import { usePowerSync } from '@powersync/react'
import { useCallback } from 'react'
import { Alert } from 'react-native'

import { useSession } from '../auth/SessionContext.tsx'

/**
 * Signs out, first asking when changes made offline haven't been sent yet, since signing out deletes them with the
 * rest of the account's data on the phone.
 */
const useSignOut = () => {
  const db = usePowerSync()
  const { signOut } = useSession()

  return useCallback(async () => {
    const count = await countUnsentChanges(db)
    if (count === 0) {
      await signOut()
      return
    }

    Alert.alert(
      'Sign out and lose unsent changes?',
      "Some changes you made offline haven't been sent yet. Signing out now deletes them from this phone.",
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
      ],
    )
  }, [db, signOut])
}

export default useSignOut
