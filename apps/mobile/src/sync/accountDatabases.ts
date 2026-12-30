import schema from '@jalwa/client/schema'
import { ANDROID_DATABASE_PATH, IOS_LIBRARY_PATH } from '@op-engineering/op-sqlite'
import { PowerSyncDatabase } from '@powersync/react-native'
import { Directory, File } from 'expo-file-system'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'

import { deletePendingFiles, deletePendingFilesExcept } from '../attachments/files.ts'
import setupMessageSearch from '@jalwa/client/setupMessageSearch'
import { deleteRecentSearches } from '../search/useRecentSearches.ts'

// 32 random bytes, as hex: SQLCipher's key for one account's database
const KEY_BYTES = 32

// A database file and the files SQLite keeps beside it
const FILE_PATTERN = /^jalwa-(.+)\.db(-wal|-shm|-journal)?$/
const FILE_SUFFIXES = ['', '-wal', '-shm', '-journal']

// Each account's database while it is opening or open, so closing or deleting it waits for an open still under way
const databases = new Map<string, Promise<PowerSyncDatabase>>()
const closing = new Map<string, Promise<void>>()

const fileNameOf = (userId: string) => `jalwa-${userId}.db`
const keyNameOf = (userId: string) => `jalwa.databaseKey.${userId}`

// Where OP-SQLite keeps a database it is given no location for
const databaseDirectory = () =>
  new Directory(`file://${Platform.OS === 'ios' ? IOS_LIBRARY_PATH : ANDROID_DATABASE_PATH}`)

const makeKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(KEY_BYTES)), (byte) => byte.toString(16).padStart(2, '0')).join('')

const deleteFiles = (userId: string) => {
  for (const suffix of FILE_SUFFIXES) {
    const file = new File(databaseDirectory(), `${fileNameOf(userId)}${suffix}`)
    if (file.exists) file.delete()
  }
}

/** How much room the account's database takes on the phone, in bytes, with the files SQLite keeps beside it. */
export const databaseSizeOf = (userId: string) =>
  FILE_SUFFIXES.reduce((total, suffix) => {
    const file = new File(databaseDirectory(), `${fileNameOf(userId)}${suffix}`)
    return total + (file.exists ? file.size : 0)
  }, 0)

const create = (userId: string, encryptionKey: string) =>
  new PowerSyncDatabase({ schema, database: { dbFilename: fileNameOf(userId), sqliteOptions: { encryptionKey } } })

const open = async (userId: string) => {
  // Never two on one file: a push's sync can close the database just as the screens open it again
  await closing.get(userId)

  let encryptionKey = await SecureStore.getItemAsync(keyNameOf(userId))
  if (!encryptionKey) {
    // A file without its key, as after restoring a backup to a new phone, can never be read, so start again
    deleteFiles(userId)
    encryptionKey = makeKey()
    await SecureStore.setItemAsync(keyNameOf(userId), encryptionKey)
  }

  const db = create(userId, encryptionKey)
  try {
    await db.waitForReady()
    await setupMessageSearch(db)
    return db
  } catch (error) {
    // The server holds everything, so an unreadable file is replaced and synced again
    console.warn('[SYNC] Could not read the database on the phone, so starting it again', error)
    await db.close().catch(() => undefined)
    deleteFiles(userId)
    const fresh = create(userId, encryptionKey)
    await fresh.waitForReady()
    await setupMessageSearch(fresh)
    return fresh
  }
}

/**
 * The account's own database on the phone, encrypted with SQLCipher under a key kept in the keychain or keystore.
 * Each account on the phone has its own, so switching accounts never mixes their rows. Opening it again gives the
 * same instance.
 */
export const openAccountDatabase = (userId: string): Promise<PowerSyncDatabase> => {
  const existing = databases.get(userId)
  if (existing) return existing

  const opening = open(userId)
  databases.set(userId, opening)
  opening.catch(() => {
    if (databases.get(userId) === opening) databases.delete(userId)
  })
  return opening
}

// Stops syncing and closes the database, keeping its rows for next time. Waits for an open still under way
export const closeAccountDatabase = async (userId: string) => {
  const opening = databases.get(userId)
  if (opening) {
    databases.delete(userId)
    const closed = opening.then(
      (db) =>
        db.close().catch((error: unknown) => {
          console.warn('[SYNC] Could not close the database', error)
        }),
      () => undefined,
    )
    closing.set(userId, closed)
    void closed.finally(() => {
      if (closing.get(userId) === closed) closing.delete(userId)
    })
  }
  await closing.get(userId)
}

/**
 * Deletes the account's database and its key from the phone. Only for signing out, or when the backend says the
 * session has ended: never on an error or being offline, since local writes waiting to upload would be lost.
 */
export const deleteAccountDatabase = async (userId: string) => {
  try {
    await closeAccountDatabase(userId)
    deleteFiles(userId)
    deletePendingFiles(userId)
  } finally {
    await deleteRecentSearches(userId).catch(() => undefined)
    await SecureStore.deleteItemAsync(keyNameOf(userId))
  }
}

/**
 * Deletes the database files of every account but these, and their files waiting to upload, at launch. Catches files a sign-out left behind when the
 * app was closed part way through it. Their keys stay in the keychain, but without the files they open nothing.
 */
export const deleteAccountDatabasesExcept = (userIds: string[]) => {
  const directory = databaseDirectory()
  if (!directory.exists) return

  for (const entry of directory.list()) {
    const userId = FILE_PATTERN.exec(entry.name)?.[1]
    if (entry instanceof File && userId && !userIds.includes(userId)) entry.delete()
  }
  deletePendingFilesExcept(userIds)
}
