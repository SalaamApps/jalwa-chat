import type { PowerSyncDatabase } from '@powersync/react-native'

/** Resolves true once the message is in the database on the phone, or false if it isn't within the time given. */
const waitForMessage = async (db: PowerSyncDatabase, messageId: string, timeoutMs: number): Promise<boolean> => {
  const abort = new AbortController()
  const timeout = setTimeout(() => {
    abort.abort()
  }, timeoutMs)

  try {
    for await (const result of db.watch('SELECT 1 FROM message WHERE id = ?', [messageId], { signal: abort.signal })) {
      if ((result.rows?.length ?? 0) > 0) return true
    }
    return false
  } finally {
    clearTimeout(timeout)
    abort.abort()
  }
}

export default waitForMessage
