import createConnector from '@jalwa/client/createConnector'
import { Platform } from 'react-native'

import { closeAccountDatabase, deleteAccountDatabase, openAccountDatabase } from './accountDatabases.ts'
import { isScreenSync, isScreenSyncCatchingUp, restartScreenSync } from './screenSync.ts'
import waitForMessage from './waitForMessage.ts'
import request from '../api/request.ts'
import { readAccounts } from '../auth/sessionStorage.ts'
import type { PushData } from '../notifications/pushData.ts'

// How long the screens' stream has to bring a pushed message before it's taken for dead and started again
const SCREEN_SYNC_GRACE_MS = 3 * 1000 // 3 s
// How long a push keeps a closed app syncing for its message: well inside the time Android lets a woken app run
const PUSH_SYNC_MS = 20 * 1000 // 20 s

// Pushes under way, as Android can hand the same one to both the background task and the open app's listener
const pushesSyncing = new Set<string>()
// Accounts a push is syncing while no screen does, with how many pushes are waiting on each
const pushSyncsByUser = new Map<string, number>()

// Syncs an account no screen shows until the message arrives, then stops, unless the screens took it over meanwhile
const syncClosedAccount = async ({ userId, messageId }: PushData) => {
  const account = (await readAccounts()).accounts.find((stored) => stored.userId === userId)
  if (!account) return

  const db = await openAccountDatabase(userId)
  pushSyncsByUser.set(userId, (pushSyncsByUser.get(userId) ?? 0) + 1)
  try {
    if (pushSyncsByUser.get(userId) === 1) {
      const connector = createConnector((path, options) => request(path, { ...options, token: account.token }))
      void db.connect(connector)
    }
    await waitForMessage(db, messageId, PUSH_SYNC_MS)
  } finally {
    const waiting = (pushSyncsByUser.get(userId) ?? 1) - 1
    if (waiting > 0) pushSyncsByUser.set(userId, waiting)
    else pushSyncsByUser.delete(userId)
    if (waiting === 0 && !isScreenSync(userId)) {
      const signedOut = !(await readAccounts()).accounts.some((stored) => stored.userId === userId)
      // Deleted if the account was signed out meanwhile, whose database the open could have made afresh. Otherwise
      // closed rather than left syncing in the background, which Android would soon freeze anyway
      await (signedOut ? deleteAccountDatabase(userId) : closeAccountDatabase(userId))
    }
  }
}

/**
 * Makes sure a pushed message reaches the database on the phone soon, so opening the notification shows it. Restarts
 * the screens' stream if it doesn't bring the message quickly, and on Android, whose pushes wake the app, syncs an
 * account no screen shows, even with the app closed. Never throws: a push still shows without it.
 */
const syncForPush = async (push: PushData) => {
  const key = `${push.userId}:${push.messageId}`
  if (pushesSyncing.has(key)) return

  pushesSyncing.add(key)
  try {
    if (isScreenSync(push.userId)) {
      const db = await openAccountDatabase(push.userId)
      const arrived = await waitForMessage(db, push.messageId, SCREEN_SYNC_GRACE_MS)
      // A stream still catching up is fresh already, as after another push's restart in a busy room
      if (!arrived && !isScreenSyncCatchingUp()) restartScreenSync(push.userId)
      return
    }

    // An iPhone's pushes never wake the app, and its keychain can be shut while the phone is locked
    if (Platform.OS === 'android') await syncClosedAccount(push)
  } catch (error) {
    console.warn('[PUSH] Could not sync for a push', error)
  } finally {
    pushesSyncing.delete(key)
  }
}

export default syncForPush
