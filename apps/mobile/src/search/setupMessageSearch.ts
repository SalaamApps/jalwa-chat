import { messageSearchRebuildOf, messageSearchSetupOf, POWERSYNC_MESSAGES } from '@jalwa/client/messageSearch'
import type { PowerSyncDatabase } from '@powersync/react-native'

/**
 * Sets up search over the account's messages when its database opens, before anything reads it, and puts the index
 * right if it has drifted from them, as sync leaves an edited message's old words behind. A failure is caught, so the
 * app still opens, and search says it isn't available.
 */
const setupMessageSearch = async (db: PowerSyncDatabase) => {
  try {
    await db.writeTransaction(async (transaction) => {
      for (const statement of messageSearchSetupOf(POWERSYNC_MESSAGES)) await transaction.execute(statement)
    })
    const drift = await db.get<{ drifted: number }>(
      'SELECT (SELECT count(*) FROM message_search) != (SELECT count(*) FROM ps_data__message) AS drifted',
    )
    if (!drift.drifted) return
    await db.writeTransaction(async (transaction) => {
      for (const statement of messageSearchRebuildOf(POWERSYNC_MESSAGES)) await transaction.execute(statement)
    })
  } catch (error) {
    console.error('[SEARCH] Could not set up message search', error)
  }
}

export default setupMessageSearch
