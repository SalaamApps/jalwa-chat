import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import InvalidSignInCodeError from '../../errors/InvalidSignInCodeError.ts'
import NoAccountError from '../../errors/NoAccountError.ts'
import { SIGN_IN_ATTEMPTS_PER_EMAIL, SIGN_IN_ATTEMPTS_PER_EMAIL_PER_DAY } from '../../limits.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import createSession from './createSession.ts'
import hashSignInCode from './hashSignInCode.ts'
import normaliseEmail from './normaliseEmail.ts'
import findPendingInvites from '../members/findPendingInvites.ts'
import projectPendingInvites from '../members/projectPendingInvites.ts'
import projectUserProfile from './projectUserProfile.ts'

type SignInWithCode = {
  email: string
  code: string
  secretKey: string
  // Closed, a first sign-in makes an account only for an address with an invite to accept
  signup: 'open' | 'closed'
}

/**
 * Exchanges an emailed code for a session. Any unexpired, unused code for the address works, once. Every attempt
 * counts towards the address's limits, for 15 minutes and for the day, before the code is checked, so parallel
 * guesses cannot get round them. Signing in for the first time makes the account, where anyone may start an
 * organisation, or else only for an address with an invite. Refused only once the code is right, so it never tells
 * anyone else which addresses have an account.
 */
const signInWithCode = async (db: Kysely<Database>, { email, code, secretKey, signup }: SignInWithCode) => {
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

    if (signup === 'closed') {
      const account = await trx
        .selectFrom('app.user')
        .select('id')
        .where('email', '=', normalisedEmail)
        .executeTakeFirst()
      // The code stays unused, as the transaction is undone, so it still works once an invite comes
      if (!account && (await findPendingInvites(trx, normalisedEmail)).length === 0) throw new NoAccountError()
    }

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
