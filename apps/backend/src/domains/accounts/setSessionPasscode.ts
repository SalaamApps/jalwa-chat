import { hash } from '@node-rs/argon2'
import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import startUnlock from './startUnlock.ts'

/**
 * Sets, changes or (with null) removes the session's passcode. A session given one stays unlocked here, so it returns
 * the proof this device sends from now on.
 */
const setSessionPasscode = async (
  db: Kysely<Database>,
  sessionId: string,
  passcode: string | null,
): Promise<{ unlockProof: string | null }> => {
  if (passcode === null) {
    await db
      .updateTable('app.session')
      .set({ passcode_hash: null, unlock_proof_hash: null, unlock_proof_used_at: null })
      .where('id', '=', sessionId)
      .execute()
    return { unlockProof: null }
  }

  const passcodeHash = await hash(passcode)
  return db.transaction().execute(async (trx) => {
    await trx.updateTable('app.session').set({ passcode_hash: passcodeHash }).where('id', '=', sessionId).execute()
    return { unlockProof: await startUnlock(trx, sessionId) }
  })
}

export default setSessionPasscode
