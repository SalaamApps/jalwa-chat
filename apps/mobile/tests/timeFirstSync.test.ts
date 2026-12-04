import { beforeEach, describe, expect, it, vi } from 'vitest'

import timeFirstSync from '../src/sync/timeFirstSync.ts'

// The phone's app state, faked: what it is now, and who hears of a change
const app = vi.hoisted(() => ({ currentState: 'active', listeners: new Set<() => void>() }))

vi.mock('react-native', () => ({
  AppState: {
    get currentState() {
      return app.currentState
    },
    addEventListener: (_event: string, listener: () => void) => {
      app.listeners.add(listener)
      return { remove: () => app.listeners.delete(listener) }
    },
  },
}))

const setUp = ({ hasSynced = false, hasRoomList = false } = {}) => {
  const status = { hasSynced, downloadProgress: null as object | null, hasRoomList }
  const listeners = new Set<() => void>()
  const db = {
    currentStatus: {
      get hasSynced() {
        return status.hasSynced
      },
      get downloadProgress() {
        return status.downloadProgress
      },
      statusForPriority: () => ({ hasSynced: status.hasRoomList }),
    },
    registerListener: ({ statusChanged }: { statusChanged: () => void }) => {
      listeners.add(statusChanged)
      return () => listeners.delete(statusChanged)
    },
  } as unknown as Parameters<typeof timeFirstSync>[0]
  const onDone = vi.fn()
  const stop = timeFirstSync(db, onDone)
  const change = (changes: Partial<typeof status>) => {
    Object.assign(status, changes)
    for (const listener of listeners) listener()
  }
  return { change, onDone, stop, listeners }
}

const setApp = (state: string) => {
  app.currentState = state
  for (const listener of app.listeners) listener()
}

beforeEach(() => {
  vi.useFakeTimers()
  app.currentState = 'active'
  app.listeners.clear()
})

describe('timeFirstSync', () => {
  it('should count from the first data until everything is here, once', () => {
    const { change, onDone, listeners } = setUp()
    vi.advanceTimersByTime(5000)
    change({ downloadProgress: {} })
    vi.advanceTimersByTime(800)
    change({ hasRoomList: true })
    vi.advanceTimersByTime(400)
    change({ hasSynced: true, downloadProgress: null })

    expect(onDone.mock.calls).toEqual([[1200]])
    expect([listeners.size, app.listeners.size]).toEqual([0, 0])
  })

  it('should leave out time offline and time in the background', () => {
    const { change, onDone } = setUp()
    change({ downloadProgress: {} })
    vi.advanceTimersByTime(300)
    change({ downloadProgress: null })
    vi.advanceTimersByTime(60_000)
    change({ downloadProgress: {} })
    vi.advanceTimersByTime(200)
    setApp('background')
    vi.advanceTimersByTime(60_000)
    setApp('active')
    vi.advanceTimersByTime(100)
    change({ hasSynced: true, downloadProgress: null })

    expect(onDone).toHaveBeenCalledWith(600)
  })

  it('should not time a database that has synced, or that began to before the app was closed', () => {
    for (const started of [{ hasSynced: true }, { hasRoomList: true }]) {
      const { listeners, onDone } = setUp(started)
      expect(listeners.size).toBe(0)
      expect(onDone).not.toHaveBeenCalled()
    }
  })

  it('should say nothing once stopped, as when the account is signed out', () => {
    const { change, onDone, stop } = setUp()
    change({ downloadProgress: {} })
    stop()
    change({ hasSynced: true, downloadProgress: null })

    expect(onDone).not.toHaveBeenCalled()
  })
})
