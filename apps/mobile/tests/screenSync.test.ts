import type { PowerSyncBackendConnector } from '@powersync/common'
import type { PowerSyncDatabase, SyncStatus } from '@powersync/react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  claimScreenSync,
  connectScreenSync,
  isScreenSyncCatchingUp,
  releaseScreenSync,
  restartScreenSync,
} from '../src/sync/screenSync.ts'

// A database that counts its connects and lets the test apply checkpoints
const fakeDatabase = () => {
  const listeners = new Set<(status: SyncStatus) => void>()
  let lastSyncedAt = new Date(1000)
  const db = {
    connects: 0,
    get currentStatus() {
      return { lastSyncedAt } as SyncStatus
    },
    connect: () => {
      db.connects += 1
      return Promise.resolve()
    },
    registerListener: ({ statusChanged }: { statusChanged: (status: SyncStatus) => void }) => {
      listeners.add(statusChanged)
      return () => listeners.delete(statusChanged)
    },
    report: (status: { lastSyncedAt: Date }) => {
      for (const listener of listeners) listener(status as SyncStatus)
    },
    applyCheckpoint: () => {
      lastSyncedAt = new Date(lastSyncedAt.getTime() + 1000)
      db.report({ lastSyncedAt })
    },
  }
  return db
}

const connectionOf = (db: ReturnType<typeof fakeDatabase>) => ({
  db: db as unknown as PowerSyncDatabase,
  connector: {} as PowerSyncBackendConnector,
})

describe('screenSync', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    releaseScreenSync('mo')
    vi.useRealTimers()
  })

  it('should hold writes back from connecting until PowerSync applies a checkpoint', () => {
    const db = fakeDatabase()
    claimScreenSync('mo')

    connectScreenSync('mo', connectionOf(db))
    expect(isScreenSyncCatchingUp()).toBe(true)

    // Connecting changes the status without a checkpoint, as does one held back by writes waiting to upload
    db.report({ lastSyncedAt: new Date(1000) })
    expect(isScreenSyncCatchingUp()).toBe(true)

    db.applyCheckpoint()
    expect(isScreenSyncCatchingUp()).toBe(false)
  })

  it('should stop holding writes back after 10 s without a checkpoint, as offline', () => {
    const db = fakeDatabase()
    claimScreenSync('mo')
    connectScreenSync('mo', connectionOf(db))

    vi.advanceTimersByTime(10 * 1000)

    expect(isScreenSyncCatchingUp()).toBe(false)
  })

  it('should start a fresh stream on a restart and hold writes back again until it catches up', () => {
    const db = fakeDatabase()
    claimScreenSync('mo')
    connectScreenSync('mo', connectionOf(db))
    db.applyCheckpoint()

    restartScreenSync('mo')

    expect(db.connects).toBe(2)
    expect(isScreenSyncCatchingUp()).toBe(true)
    db.applyCheckpoint()
    expect(isScreenSyncCatchingUp()).toBe(false)
  })

  it('should leave alone an account the screens no longer sync, as after switching accounts', () => {
    const db = fakeDatabase()
    claimScreenSync('mo')
    connectScreenSync('mo', connectionOf(db))
    releaseScreenSync('mo')

    restartScreenSync('mo')
    connectScreenSync('mo', connectionOf(db))

    expect(db.connects).toBe(1)
    expect(isScreenSyncCatchingUp()).toBe(false)
  })

  it('should not let an earlier connect end a later one’s catching up', () => {
    const db = fakeDatabase()
    claimScreenSync('mo')
    connectScreenSync('mo', connectionOf(db))
    vi.advanceTimersByTime(9 * 1000)

    restartScreenSync('mo')
    vi.advanceTimersByTime(2 * 1000)

    expect(isScreenSyncCatchingUp()).toBe(true)
  })
})
