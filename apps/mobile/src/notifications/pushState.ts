import { type Directory, File, Paths } from 'expo-file-system'
import * as Notifications from 'expo-notifications'
import { useSyncExternalStore } from 'react'
import { AppState, Platform } from 'react-native'

import {
  type PushState,
  unreadTotalOf,
  withLockedAccounts,
  withoutAccount,
  withPushRoom,
  withUnreadRooms,
} from './pushStateEdits.ts'

export type { PushState } from './pushStateEdits.ts'

/**
 * The push state (see `pushStateEdits.ts`), kept in two files: `push-state.json` with the unread rooms, which the
 * extension also writes, and `locked-accounts.json`, which only the app writes, so the extension can never write back
 * an old list of locks. On iPhone the notification service extension reads both from the shared App Group to set the
 * icon's number and hide a locked account's text, and adds the room a push is about; on Android the app's background
 * task does the same. The icon counts every account's rooms, so nothing waiting for a child's account goes unseen.
 */
export const APP_GROUP = 'group.chat.jalwa.app'

let where: Directory | null | undefined

export const pushFolder = (): Directory | null => {
  if (where !== undefined) return where
  if (Platform.OS !== 'ios') return (where = Paths.document)
  // Without the App Group, as in a build missing its entitlement, the extension would see no locks and show every
  // locked account's text: nothing is kept rather than kept where it can't look
  where = (Paths.appleSharedContainers as Partial<Record<string, Directory>>)[APP_GROUP] ?? null
  if (!where) console.error('[PUSH] The App Group is missing, so pushes can’t hide a locked account’s text')
  return where
}

const readJson = <Value>(name: string, fallback: Value): Value => {
  try {
    const folder = pushFolder()
    const stored = folder && new File(folder, name)
    return stored?.exists ? (JSON.parse(stored.textSync()) as Value) : fallback
  } catch {
    return fallback
  }
}

const writeJson = (name: string, value: unknown) => {
  const folder = pushFolder()
  if (!folder) return
  new File(folder, name).write(JSON.stringify(value)).catch((error: unknown) => {
    console.warn(`[PUSH] Could not save ${name}`, error)
  })
}

export const readPushState = (): PushState => ({
  unreadRoomIds: readJson<Partial<Pick<PushState, 'unreadRoomIds'>>>('push-state.json', {}).unreadRoomIds ?? {},
  lockedUserIds: readJson<string[]>('locked-accounts.json', []),
})

let state: PushState | null = null
const listeners = new Set<() => void>()

const current = () => (state ??= readPushState())

// shortcut: the app and the extension can both write the unread rooms at once and one change be lost until the app
// next counts; a file lock would settle it, if badges show wrong
const save = (next: PushState) => {
  const last = current()
  if (next === last) return
  state = next
  if (next.unreadRoomIds !== last.unreadRoomIds) {
    writeJson('push-state.json', { unreadRoomIds: next.unreadRoomIds })
    Notifications.setBadgeCountAsync(unreadTotalOf(next)).catch((error: unknown) => {
      console.warn('[PUSH] Could not set the icon’s number', error)
    })
  }
  if (next.lockedUserIds !== last.lockedUserIds) writeJson('locked-accounts.json', next.lockedUserIds)
  for (const listener of listeners) listener()
}

// The account's unread rooms as its database counts them, replacing any a push added
export const rememberUnreadRooms = (userId: string, roomIds: string[]) => {
  save(withUnreadRooms(current(), userId, roomIds))
}

// A push's room, counted at once, before the app next opens the account: what the extension does on iPhone
export const addUnreadRoom = (userId: string, roomId: string) => {
  state = readPushState()
  save(withPushRoom(state, userId, roomId))
}

export const rememberLockedAccounts = (userIds: string[]) => {
  save(withLockedAccounts(current(), userIds))
}

export const forgetAccountPushState = (userId: string) => {
  save(withoutAccount(current(), userId))
}

// The extension or a background task may have added rooms while the app was away
AppState.addEventListener('change', (appState) => {
  if (appState !== 'active') return
  state = readPushState()
  for (const listener of listeners) listener()
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const usePushState = () => useSyncExternalStore(subscribe, current)
