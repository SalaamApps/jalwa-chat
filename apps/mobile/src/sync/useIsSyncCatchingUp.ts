import { useSyncExternalStore } from 'react'

import { isScreenSyncCatchingUp, subscribeToCatchingUp } from './screenSync.ts'

/**
 * Whether the screens' sync has just connected and not yet caught up. A screen holds back its writes meanwhile, so
 * they don't hold back what is arriving.
 */
const useIsSyncCatchingUp = () => useSyncExternalStore(subscribeToCatchingUp, isScreenSyncCatchingUp)

export default useIsSyncCatchingUp
