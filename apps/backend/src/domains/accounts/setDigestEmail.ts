import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import HasEmailError from '../../errors/HasEmailError.ts'
import InvalidSignInCodeError from '../../errors/InvalidSignInCodeError.ts'
import { SIGN_IN_ATTEMPTS_PER_EMAIL, SIGN_IN_ATTEMPTS_PER_EMAIL_PER_DAY } from '../../limits.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import hashSignInCode from './hashSignInCode.ts'
import normaliseEmail from './normaliseEmail.ts'

type SetDigestEmail = {
  userId: string
  email: string
  // A code sent to the address, which proves it is theirs
  code: string
  secretKey: string
}

/**
 * Gives a managed account an address for the email of unread messages, once a code sent there proves the person has
 * it. It is only for that email: they still sign in with their username, so their organisation keeps looking after
 * the account. Guesses count towards the account's own limits. An account with its own email uses that one.
 */
const setDigestEmail = async (db: Kysely<Database>, { userId, email, code, secretKey }: SetDigestEmail) => {
  const digestEmail = normaliseEmail(email)
  // Counted per account, not per address, so guessing here cannot lock the address's owner out of signing in
  await consumeRateLimit(db, `digest_email:attempts:${userId}`, SIGN_IN_ATTEMPTS_PER_EMAIL)
  await consumeRateLimit(db, `digest_email:attempts_day:${userId}`, SIGN_IN_ATTEMPTS_PER_EMAIL_PER_DAY)

  return db.transaction().execute(async (trx) => {
    const user = await trx
      .selectFrom('app.user')
      .select(['id', 'email'])
      .where('id', '=', userId)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirstOrThrow()
    if (user.email) throw new HasEmailError()

    const used = await trx
      .updateTable('app.sign_in_code')
      .set({ used_at: new Date() })
      .where('email', '=', digestEmail)
      .where('code_hash', '=', hashSignInCode(secretKey, digestEmail, code))
      .where('purpose', '=', 'digest_email')
      .where('used_at', 'is', null)
      .where('expires_at', '>', new Date())
      .executeTakeFirst()
    if (used.numUpdatedRows === 0n) throw new InvalidSignInCodeError()

    return trx
      .updateTable('app.user')
      .set({ digest_email: digestEmail, updated_at: new Date() })
      .where('id', '=', userId)
      .returning(['id', 'digest_email'])
      .executeTakeFirstOrThrow()
  })
}

export default setDigestEmail
