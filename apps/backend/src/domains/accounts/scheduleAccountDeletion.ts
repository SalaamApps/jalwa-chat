import { ACCOUNT_DELETION_DELAY_DAYS } from '@jalwa/shared/limits'
import type { Kysely } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import InvalidSignInCodeError from '../../errors/InvalidSignInCodeError.ts'
import ManagedAccountError from '../../errors/ManagedAccountError.ts'
import enqueue from '../../jobs/enqueue.ts'
import sendEmailJob from '../../jobs/kinds/sendEmailJob.ts'
import { SIGN_IN_ATTEMPTS_PER_EMAIL, SIGN_IN_ATTEMPTS_PER_EMAIL_PER_DAY } from '../../limits.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import assertCanDeleteAccount from './assertCanDeleteAccount.ts'
import hashSignInCode from './hashSignInCode.ts'

type ScheduleAccountDeletion = {
  userId: string
  // A code sent to their own address, so someone holding their unlocked phone can't do it
  code: string
  secretKey: string
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Asks for someone's own email account to be deleted in 30 days, once a code sent to their address proves it's them.
 * Every session ends at once, so the phone in their hand signs out, and their address is told how to keep it: sign in
 * again before then. The deleteDueAccounts job deletes it when the day comes. The same refusals as deleting it apply
 * now, so nobody waits 30 days to learn it can't be done.
 */
const scheduleAccountDeletion = async (db: Kysely<Database>, { userId, code, secretKey }: ScheduleAccountDeletion) => {
  const user = await db
    .selectFrom('app.user')
    .select('email')
    .where('id', '=', userId)
    .where('deleted_at', 'is', null)
    .executeTakeFirstOrThrow()
  if (!user.email) throw new ManagedAccountError()
  const email = user.email
  // Its own budget, so wrong guesses here can't lock them out of signing in to keep the account
  await consumeRateLimit(db, `delete_account:email:${email}`, SIGN_IN_ATTEMPTS_PER_EMAIL)
  await consumeRateLimit(db, `delete_account:email_day:${email}`, SIGN_IN_ATTEMPTS_PER_EMAIL_PER_DAY)

  return db.transaction().execute(async (trx) => {
    const memberships = await assertCanDeleteAccount(trx, userId)

    const used = await trx
      .updateTable('app.sign_in_code')
      .set({ used_at: new Date() })
      .where('email', '=', email)
      .where('code_hash', '=', hashSignInCode(secretKey, email, code))
      .where('purpose', '=', 'delete_account')
      .where('used_at', 'is', null)
      .where('expires_at', '>', new Date())
      .executeTakeFirst()
    if (used.numUpdatedRows === 0n) throw new InvalidSignInCodeError()

    const deletionDueAt = new Date(Date.now() + ACCOUNT_DELETION_DELAY_DAYS * DAY_MS)
    await trx
      .updateTable('app.user')
      .set({ deletion_due_at: deletionDueAt, updated_at: new Date() })
      .where('id', '=', userId)
      .execute()
    await trx
      .updateTable('app.session')
      .set({ revoked_at: new Date() })
      .where('user_id', '=', userId)
      .where('revoked_at', 'is', null)
      .execute()

    const day = deletionDueAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    await enqueue(trx, sendEmailJob, {
      to: email,
      subject: 'Your Jalwa account will be deleted',
      text: `Your Jalwa account will be deleted on ${day}, and you've been signed out everywhere. To keep it, sign in to Jalwa before then and choose Keep my account. If you didn't ask for this, sign in now to keep it, and contact your organisation's admin.`,
    })

    for (const membership of memberships) {
      await recordAuditEvent(trx, {
        organisationId: membership.organisation_id,
        actorUserId: userId,
        action: 'account.deletion_scheduled',
        subjectType: 'user',
        subjectId: userId,
      })
    }
    return { deletionDueAt }
  })
}

export default scheduleAccountDeletion
