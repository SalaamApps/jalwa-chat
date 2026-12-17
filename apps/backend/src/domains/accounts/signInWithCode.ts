import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import InvalidSignInCodeError from '../../errors/InvalidSignInCodeError.ts'
import { SIGN_IN_ATTEMPTS_PER_EMAIL, SIGN_IN_ATTEMPTS_PER_EMAIL_PER_DAY } from '../../limits.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import createSession from './createSession.ts'
import hashSignInCode from './hashSignInCode.ts'
import normaliseEmail from './normaliseEmail.ts'
import projectPendingInvites from '../members/projectPendingInvites.ts'
import projectUserProfile from './projectUserProfile.ts'

type SignInWithCode = {
  email: string
  code: string
  secretKey: string
}

/**
 * Exchanges an emailed code for a session. Any unexpired, unused code for the address works, once. Every attempt
 * counts towards the address's limits, for 15 minutes and for the day, before the code is checked, so parallel
 * guesses cannot get round them. Signing in for the first time makes the account.
 */
const signInWithCode = async (db: Kysely<Database>, { email, code, secretKey }: SignInWithCode) => {
  const normalisedEmail = normaliseEmail(email)
  await consumeRateLimit(db, `sign_in:email:${normalisedEmail}`, SIGN_IN_ATTEMPTS_PER_EMAIL)
  await consumeRateLimit(db, `sign_in:email_day:${normalisedEmail}`, SIGN_IN_ATTEMPTS_PER_EMAIL_PER_DAY)

  return db.transaction().execute(async (trx) => {
    // Marking the code used only where it is still unused means two requests racing with the same code get one session
    const used = await trx
      .updateTable('app.sign_in_code')
      .set({ used_at: new Date() })
      .where('email', '=', normalisedEmail)
      .where('code_hash', '=', hashSignInCode(secretKey, normalisedEmail, code))
      .where('purpose', '=', 'sign_in')
      .where('used_at', 'is', null)
      .where('expires_at', '>', new Date())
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

    await projectUserProfile(trx, user.id)
    await projectPendingInvites(trx, normalisedEmail)

    const token = await createSession(trx, user.id)
    return { token, user }
  })
}

export default signInWithCode
