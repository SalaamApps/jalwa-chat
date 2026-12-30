import type { PowerSyncBackendConnector } from '@powersync/common'
import type { PowerSyncDatabase } from '@powersync/react-native'

type Connection = { db: PowerSyncDatabase; connector: PowerSyncBackendConnector }

// The longest the screens hold back writes while catching up. Offline, the first checkpoint never comes, and reading
// should still mark rooms read
const CATCH_UP_MAX_MS = 10 * 1000 // 10 s

// The account the app's screens keep syncing, claimed before its database opens so a push's own sync never stops
// it, and its connection once it has one
let current: { userId: string; connection: Connection | null } | null = null

// Set from connecting until PowerSync applies a checkpoint. It applies none while the phone has writes waiting to
// upload, so a write made then, as opening a room to read it, holds back the message the person opened the app for
// until the write has uploaded: several round trips on a slow connection
let catchingUp = false
let stopCatchingUp: (() => void) | null = null
const catchingUpListeners = new Set<() => void>()

const setCatchingUp = (value: boolean) => {
  if (catchingUp === value) return
  catchingUp = value
  for (const listener of catchingUpListeners) listener()
}

const connect = ({ db, connector }: Connection) => {
  stopCatchingUp?.()
  const syncedBefore = db.currentStatus.lastSyncedAt?.getTime() ?? 0
  // Only called once both below are set
  const stop = () => {
    clearTimeout(timeout)
    removeListener()
    if (stopCatchingUp === stop) stopCatchingUp = null
  }
  const finish = () => {
    stop()
    setCatchingUp(false)
  }
  const timeout = setTimeout(finish, CATCH_UP_MAX_MS)
  const removeListener = db.registerListener({
    statusChanged: (status) => {
      if ((status.lastSyncedAt?.getTime() ?? 0) > syncedBefore) finish()
    },
  })
  stopCatchingUp = stop
  setCatchingUp(true)

  void db.connect(connector)
}

export const claimScreenSync = (userId: string) => {
  current = { userId, connection: null }
}

// Starts the screens' sync of the account, once its database is open
export const connectScreenSync = (userId: string, connection: Connection) => {
  if (current?.userId !== userId) return
  current.connection = connection
  connect(connection)
}

export const releaseScreenSync = (userId: string) => {
  if (current?.userId !== userId) return
  current = null
  stopCatchingUp?.()
  setCatchingUp(false)
}

export const isScreenSync = (userId: string) => current?.userId === userId

/**
 * Starts the screens' sync of the account again at once, with a fresh stream. For a connection that may have died
 * without an error, as a phone's often does while it sleeps: PowerSync would wait on it for good, or, after an
 * error, wait 5 s and then try a token that ran out while the phone slept, and wait 5 s more.
 */
export const restartScreenSync = (userId: string) => {
  const connection = current?.userId === userId ? current.connection : null
  if (connection) connect(connection)
}

export const isScreenSyncCatchingUp = () => catchingUp

export const subscribeToCatchingUp = (listener: () => void) => {
  catchingUpListeners.add(listener)
  return () => {
    catchingUpListeners.delete(listener)
  }
}
