import { randomBytes } from 'node:crypto'

import type { Kysely, Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import hashSecret from './hashSecret.ts'

const UNLOCK_PROOF_BYTES = 32

/**
 * Hands the session a new unlock proof, which ends the last one, and returns it. Only its hash is kept, so this is the
 * only time it exists in full.
 */
const startUnlock = async (db: Kysely<Database> | Transaction<Database>, sessionId: string): Promise<string> => {
  const unlockProof = randomBytes(UNLOCK_PROOF_BYTES).toString('base64url')

  await db
    .updateTable('app.session')
    .set({ unlock_proof_hash: hashSecret(unlockProof), unlock_proof_used_at: new Date() })
    .where('id', '=', sessionId)
    .execute()

  return unlockProof
}

export default startUnlock
