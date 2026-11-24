import type { SyncStatus } from '@powersync/react-native'
import { describe, expect, it } from 'vitest'

import firstSyncOf, { ROOM_LIST_PRIORITY } from '../src/sync/firstSyncOf.ts'

type Status = Parameters<typeof firstSyncOf>[0]

const statusOf = ({
  hasSynced,
  roomListSynced,
  fraction,
  downloadError,
}: {
  hasSynced?: boolean
  roomListSynced?: boolean
  fraction?: number
  downloadError?: Error
}): Status => ({
  hasSynced,
  downloadError,
  statusForPriority: (priority: number) =>
    priority === ROOM_LIST_PRIORITY ? { priority, hasSynced: roomListSynced } : undefined,
  downloadProgress:
    fraction === undefined
      ? null
      : ({
          untilPriority: () => ({ downloadedFraction: fraction, downloadedOperations: 0, totalOperations: 0 }),
        } as unknown as SyncStatus['downloadProgress']),
})

describe('firstSyncOf', () => {
  it('should wait while nothing has arrived', () => {
    expect(firstSyncOf(statusOf({}))).toEqual({ ready: false, fraction: null, failing: false })
  })

  it('should show how much of the room list has arrived', () => {
    expect(firstSyncOf(statusOf({ fraction: 0.4 })).fraction).toBe(0.4)
  })

  it('should open the app once the room list is on the phone, before the messages', () => {
    expect(firstSyncOf(statusOf({ roomListSynced: true, hasSynced: false })).ready).toBe(true)
  })

  it('should open the app straight away once everything has synced before, even offline', () => {
    const offline = statusOf({ hasSynced: true, downloadError: new Error('Network request failed') })

    expect(firstSyncOf(offline)).toEqual({ ready: true, fraction: null, failing: true })
  })

  it('should say when the first sync is waiting for a connection', () => {
    expect(firstSyncOf(statusOf({ downloadError: new Error('Network request failed') })).failing).toBe(true)
  })
})
