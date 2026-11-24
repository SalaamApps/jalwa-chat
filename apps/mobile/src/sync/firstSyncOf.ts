import type { SyncStatus } from '@powersync/react-native'

// The streams that hold the room list, `me` and `my_state`, have this priority, so they arrive before any message
export const ROOM_LIST_PRIORITY = 1

type Status = Pick<SyncStatus, 'hasSynced' | 'statusForPriority' | 'downloadProgress' | 'downloadError'>

export type FirstSync = {
  // The room list is on the phone, so the app can open while messages carry on arriving
  ready: boolean
  // How much of the room list has arrived, from 0 to 1, once PowerSync knows how much there is
  fraction: number | null
  // The last try to download failed, such as when the phone is offline
  failing: boolean
}

// Where the first sync of an account has got to, from PowerSync's status
const firstSyncOf = (status: Status): FirstSync => ({
  ready: status.hasSynced === true || status.statusForPriority(ROOM_LIST_PRIORITY)?.hasSynced === true,
  fraction: status.downloadProgress?.untilPriority(ROOM_LIST_PRIORITY).downloadedFraction ?? null,
  failing: status.downloadError !== undefined,
})

export default firstSyncOf
