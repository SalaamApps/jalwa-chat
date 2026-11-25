import type { SyncStatus } from '@powersync/react-native'

type Status = Pick<SyncStatus, 'connected' | 'connecting' | 'hasSynced' | 'downloadError'>

/**
 * What the room list says about sync, if anything: offline, when the phone can't reach the server and isn't trying
 * yet, or still syncing, while messages beyond the room list are still arriving after the first sync.
 */
const syncBannerOf = (status: Status): 'offline' | 'syncing' | null => {
  if (!status.connected && (!status.connecting || status.downloadError !== undefined)) return 'offline'
  if (status.hasSynced !== true) return 'syncing'
  return null
}

export default syncBannerOf
