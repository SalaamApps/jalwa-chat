import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import EmailTakenError from '../../errors/EmailTakenError.ts'
import InvalidSignInCodeError from '../../errors/InvalidSignInCodeError.ts'
import ManagedAccountError from '../../errors/ManagedAccountError.ts'
import enqueue from '../../jobs/enqueue.ts'
import sendEmailJob from '../../jobs/kinds/sendEmailJob.ts'
import { SIGN_IN_ATTEMPTS_PER_EMAIL, SIGN_IN_ATTEMPTS_PER_EMAIL_PER_DAY } from '../../limits.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import projectPendingInvites from '../members/projectPendingInvites.ts'
import hashSignInCode from './hashSignInCode.ts'
import normaliseEmail from './normaliseEmail.ts'
import projectUserProfile from './projectUserProfile.ts'

type ChangeEmail = {
  userId: string
  email: string
  // A code sent to the new address, which proves it is theirs
  code: string
  secretKey: string
}

/**
 * Moves an account to a new email address, once a code sent there proves the person has it. Guesses count towards
 * the new address's sign-in limits. The old address is told, so a stolen session cannot take an account quietly.
 * Invites to the new address become theirs to accept, and those to the old one stop showing. A managed account has
 * no address to change, and an address another account has is refused.
 */
const changeEmail = async (db: Kysely<Database>, { userId, email, code, secretKey }: ChangeEmail) => {
  const newEmail = normaliseEmail(email)
  await consumeRateLimit(db, `sign_in:email:${newEmail}`, SIGN_IN_ATTEMPTS_PER_EMAIL)
  await consumeRateLimit(db, `sign_in:email_day:${newEmail}`, SIGN_IN_ATTEMPTS_PER_EMAIL_PER_DAY)

  return db.transaction().execute(async (trx) => {
    const user = await trx
      .selectFrom('app.user')
      .select(['id', 'email'])
      .where('id', '=', userId)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirstOrThrow()
    if (!user.email) throw new ManagedAccountError()
    if (user.email === newEmail) return user

    const used = await trx
      .updateTable('app.sign_in_code')
      .set({ used_at: new Date() })
      .where('email', '=', newEmail)
      .where('code_hash', '=', hashSignInCode(secretKey, newEmail, code))
      .where('purpose', '=', 'change_email')
      .where('used_at', 'is', null)
      .where('expires_at', '>', new Date())
      .executeTakeFirst()
    if (used.numUpdatedRows === 0n) throw new InvalidSignInCodeError()

    const taken = await trx.selectFrom('app.user').select('id').where('email', '=', newEmail).executeTakeFirst()
    if (taken) throw new EmailTakenError()

    const updated = await trx
      .updateTable('app.user')
      .set({ email: newEmail, updated_at: new Date() })
      .where('id', '=', userId)
      .returning(['id', 'email'])
      .executeTakeFirstOrThrow()

    await projectUserProfile(trx, userId)
    await trx.deleteFrom('sync.pending_invite').where('user_id', '=', userId).execute()
    await projectPendingInvites(trx, newEmail)

    await enqueue(trx, sendEmailJob, {
      to: user.email,
      subject: 'Your Jalwa email address was changed',
      text: `The email address on your Jalwa account was changed to ${newEmail}. If you did not do this, contact your organisation's admin.`,
    })

    return updated
  })
}

export default changeEmail
