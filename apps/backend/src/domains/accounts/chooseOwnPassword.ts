import { hash, verify } from '@node-rs/argon2'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import SameAsSlipPasswordError from '../../errors/SameAsSlipPasswordError.ts'

type ChooseOwnPassword = {
  userId: string
  // The session choosing it, which stays signed in
  sessionId: string
  password: string
}

/**
 * Replaces the password on a sign-in slip with one the person chooses, at their first sign-in after an admin made the
 * account or reset its password. Signs out their other sessions, as the admin who printed the slip could have used
 * it. Refused once they have chosen one.
 */
const chooseOwnPassword = async (trx: Transaction<Database>, { userId, sessionId, password }: ChooseOwnPassword) => {
  const credential = await trx
    .selectFrom('app.password_credential')
    .select(['password_hash', 'must_change'])
    .where('user_id', '=', userId)
    .forUpdate()
    .executeTakeFirst()
  // shortcut: only the first change after a slip, until people may change theirs from settings
  if (!credential?.must_change) throw new ForbiddenError()

  if (await verify(credential.password_hash, password).catch(() => false)) throw new SameAsSlipPasswordError()

  await trx
    .updateTable('app.password_credential')
    .set({ password_hash: await hash(password), must_change: false, updated_at: new Date() })
    .where('user_id', '=', userId)
    .execute()
  await trx
    .updateTable('app.session')
    .set({ revoked_at: new Date() })
    .where('user_id', '=', userId)
    .where('id', '<>', sessionId)
    .where('revoked_at', 'is', null)
    .execute()
}

export default chooseOwnPassword
