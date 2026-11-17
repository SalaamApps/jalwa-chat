import { timingSafeEqual } from 'node:crypto'

import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import InvalidSignInCodeError from '../../errors/InvalidSignInCodeError.ts'
import { SIGN_IN_CODE_MAX_FAILED_ATTEMPTS } from '../../limits.ts'
import createSession from './createSession.ts'
import hashSecret from './hashSecret.ts'
import normaliseEmail from './normaliseEmail.ts'

type SignInWithCode = {
  email: string
  code: string
}

/**
 * Exchanges an emailed code for a session. Only the newest code for the address counts, it works once, and five
 * wrong guesses use it up. Signing in for the first time makes the account.
 */
const signInWithCode = async (db: Kysely<Database>, { email, code }: SignInWithCode) => {
  const normalisedEmail = normaliseEmail(email)

  const signInCode = await db
    .selectFrom('app.sign_in_code')
    .selectAll()
    .where('email', '=', normalisedEmail)
    .orderBy('created_at', 'desc')
    .limit(1)
    .executeTakeFirst()

  if (!signInCode) throw new InvalidSignInCodeError()
  if (signInCode.used_at) throw new InvalidSignInCodeError()
  if (signInCode.expires_at.getTime() <= Date.now()) throw new InvalidSignInCodeError()
  if (signInCode.failed_attempts >= SIGN_IN_CODE_MAX_FAILED_ATTEMPTS) throw new InvalidSignInCodeError()

  const expectedHash = Buffer.from(signInCode.code_hash, 'hex')
  const givenHash = Buffer.from(hashSecret(`${normalisedEmail}:${code}`), 'hex')

  if (!timingSafeEqual(expectedHash, givenHash)) {
    await db
      .updateTable('app.sign_in_code')
      .set((eb) => ({ failed_attempts: eb('failed_attempts', '+', 1) }))
      .where('id', '=', signInCode.id)
      .execute()

    throw new InvalidSignInCodeError()
  }

  return db.transaction().execute(async (trx) => {
    // Marking the code used only where it is still unused means two requests racing with the same code get one session
    const used = await trx
      .updateTable('app.sign_in_code')
      .set({ used_at: new Date() })
      .where('id', '=', signInCode.id)
      .where('used_at', 'is', null)
      .executeTakeFirst()

    if (used.numUpdatedRows === 0n) throw new InvalidSignInCodeError()

    await trx
      .insertInto('app.user')
      .values({ email: normalisedEmail })
      .onConflict((conflict) => conflict.column('email').where('email', 'is not', null).doNothing())
      .execute()

    const user = await trx
      .selectFrom('app.user')
      .selectAll()
      .where('email', '=', normalisedEmail)
      .where('deleted_at', 'is', null)
      .executeTakeFirst()

    if (!user) throw new InvalidSignInCodeError()

    const token = await createSession(trx, user.id)
    return { token, user }
  })
}

export default signInWithCode
