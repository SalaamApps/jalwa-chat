import { SIGN_IN_CODE_LENGTH, SIGN_IN_CODE_LIFETIME_MS } from '@jalwa/shared/limits'
import { randomInt } from 'node:crypto'

import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import type { Mailer } from '../../infra/mailer/Mailer.ts'
import { SIGN_IN_CODE_REQUESTS_PER_EMAIL } from '../../limits.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import hashSignInCode from './hashSignInCode.ts'
import normaliseEmail from './normaliseEmail.ts'

type RequestSignInCode = {
  email: string
  secretKey: string
  // The same code proves someone has an address they are moving their account to
  purpose?: 'sign_in' | 'change_email'
}

/**
 * Emails a one-time code to the address. Works the same whether or not an account exists, so the response never
 * tells anyone which addresses have one. The account is made when the code is used. Earlier codes keep working until
 * they expire, so someone asking for codes for another person's address cannot cancel the one that person has.
 */
const requestSignInCode = async (
  db: Kysely<Database>,
  mailer: Mailer,
  { email, secretKey, purpose = 'sign_in' }: RequestSignInCode,
) => {
  const normalisedEmail = normaliseEmail(email)
  await consumeRateLimit(db, `sign_in_code:email:${normalisedEmail}`, SIGN_IN_CODE_REQUESTS_PER_EMAIL)

  const code = String(randomInt(0, 10 ** SIGN_IN_CODE_LENGTH)).padStart(SIGN_IN_CODE_LENGTH, '0')

  await db
    .insertInto('app.sign_in_code')
    .values({
      email: normalisedEmail,
      code_hash: hashSignInCode(secretKey, normalisedEmail, code),
      expires_at: new Date(Date.now() + SIGN_IN_CODE_LIFETIME_MS),
    })
    .execute()

  await mailer.send(
    purpose === 'sign_in'
      ? { to: normalisedEmail, subject: 'Your Jalwa sign-in code', text: `Your code is ${code}` }
      : {
          to: normalisedEmail,
          subject: 'Confirm your new Jalwa email address',
          text: `Enter this code in Jalwa to move your account to this address: ${code}`,
        },
  )
}

export default requestSignInCode
