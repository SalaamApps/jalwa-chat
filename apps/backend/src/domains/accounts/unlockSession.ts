import { verify } from '@node-rs/argon2'
import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import WrongPasscodeError from '../../errors/WrongPasscodeError.ts'
import startUnlock from './startUnlock.ts'

/**
 * Checks the session's passcode and returns a new unlock proof. A session without a passcode needs none, so it gets
 * null. The caller limits the tries.
 */
const unlockSession = async (db: Kysely<Database>, sessionId: string, passcode: string) => {
  const { passcode_hash: passcodeHash } = await db
    .selectFrom('app.session')
    .select('passcode_hash')
    .where('id', '=', sessionId)
    .executeTakeFirstOrThrow()

  if (passcodeHash === null) return { unlockProof: null }
  if (!(await verify(passcodeHash, passcode))) throw new WrongPasscodeError()

  return { unlockProof: await startUnlock(db, sessionId) }
}

export default unlockSession
