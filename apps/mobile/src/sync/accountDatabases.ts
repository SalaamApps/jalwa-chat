import schema from '@jalwa/client/schema'
import { open } from '@op-engineering/op-sqlite'
import { PowerSyncDatabase } from '@powersync/react-native'
import * as SecureStore from 'expo-secure-store'

// 32 random bytes, as hex: SQLCipher's key for one account's database
const KEY_BYTES = 32

const databases = new Map<string, PowerSyncDatabase>()

const fileNameOf = (userId: string) => `jalwa-${userId}.db`
const keyNameOf = (userId: string) => `jalwa.databaseKey.${userId}`

const makeKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(KEY_BYTES)), (byte) => byte.toString(16).padStart(2, '0')).join('')

const findOrMakeKey = async (userId: string) => {
  const stored = await SecureStore.getItemAsync(keyNameOf(userId))
  if (stored) return stored

  const key = makeKey()
  await SecureStore.setItemAsync(keyNameOf(userId), key)
  return key
}

/**
 * The account's own database on the phone, encrypted with SQLCipher under a key kept in the keychain or keystore.
 * Each account on the phone has its own, so switching accounts never mixes their rows. Opening it again gives the
 * same instance.
 */
export const openAccountDatabase = async (userId: string): Promise<PowerSyncDatabase> => {
  const existing = databases.get(userId)
  if (existing) return existing

  const encryptionKey = await findOrMakeKey(userId)
  const db = new PowerSyncDatabase({
    schema,
    database: { dbFilename: fileNameOf(userId), sqliteOptions: { encryptionKey } },
  })
  databases.set(userId, db)
  return db
}

// Stops syncing and closes the database, keeping its rows for next time
export const closeAccountDatabase = async (userId: string) => {
  const db = databases.get(userId)
  databases.delete(userId)
  await db?.close()
}

/**
 * Deletes the account's database and its key from the phone. Only for signing out, or when the backend says the
 * session has ended: never on an error or being offline, since unsent writes would be lost.
 */
export const deleteAccountDatabase = async (userId: string) => {
  await closeAccountDatabase(userId)

  const encryptionKey = await SecureStore.getItemAsync(keyNameOf(userId))
  if (encryptionKey) open({ name: fileNameOf(userId), encryptionKey }).delete()
  await SecureStore.deleteItemAsync(keyNameOf(userId))
}
