import { type Directory, File, Paths } from 'expo-file-system'
import { useSyncExternalStore } from 'react'
import { Platform } from 'react-native'

import type { PickedFile } from '../attachments/pickedFiles.ts'
import { APP_GROUP } from '../notifications/pushState.ts'

export type PendingShare = { userId: string; roomId: string; files: PickedFile[]; text: string }

/**
 * What was shared, on its way from the share screen to the room it picked: the room's send screen takes files, with
 * the text as their caption, and its composer takes text alone. Held for one account and room, so no other ever sees
 * it, and listened to, so a room already open takes it as well as one opening.
 */
let pending: PendingShare | null = null
const listeners = new Set<() => void>()

const set = (share: PendingShare | null) => {
  pending = share
  for (const listener of listeners) listener()
}

export const holdShare = (share: PendingShare) => {
  set(share)
}

export const clearShare = () => {
  set(null)
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// The share waiting for this account's room, if any
export const usePendingShare = (userId: string, roomId: string): PendingShare | null => {
  const share = useSyncExternalStore(subscribe, () => pending)
  return share?.userId === userId && share.roomId === roomId ? share : null
}

// A file URI's path, as iOS gives the same folder with and without /private in front
const pathOf = (uri: string) => decodeURI(uri.replace(/^file:\/\//, '')).replace(/^\/private\//, '/')

/**
 * Deletes the copies iOS's share extension left in the App Group once they're sent or set aside, as nothing else does.
 * `sendFiles` has copied them where they wait to upload by then. Files from anywhere else are left alone.
 */
// shortcut: Android's copies, in the app's cache, are left for the system to clear; check in the Android pass
export const discardSharedFiles = (files: PickedFile[]) => {
  if (Platform.OS !== 'ios') return
  const folder = (Paths.appleSharedContainers as Partial<Record<string, Directory>>)[APP_GROUP]
  if (!folder) return
  const folderPath = pathOf(folder.uri)
  for (const file of files) {
    if (!pathOf(file.uri).startsWith(folderPath)) continue
    try {
      new File(file.uri).delete()
    } catch (error) {
      console.warn('[SHARE] Could not delete a shared file', error)
    }
  }
}
