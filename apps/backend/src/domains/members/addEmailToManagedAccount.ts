import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import isUniqueViolation from '../../database/isUniqueViolation.ts'
import type { Database } from '../../database/types.ts'
import EmailTakenError from '../../errors/EmailTakenError.ts'
import enqueue from '../../jobs/enqueue.ts'
import sendEmailJob from '../../jobs/kinds/sendEmailJob.ts'
import deleteAccount from '../accounts/deleteAccount.ts'
import normaliseEmail from '../accounts/normaliseEmail.ts'
import projectUserProfile from '../accounts/projectUserProfile.ts'
import findManagedAccountOrFail from './findManagedAccountOrFail.ts'
import projectPendingInvites from './projectPendingInvites.ts'

type AddEmailToManagedAccount = {
  organisationId: string
  userId: string
  email: string
}

/**
 * Turns a managed account into one of the person's own, which signs in with codes sent to the address. Its username
 * and password go, and it is signed out everywhere, so only whoever has the address can sign in from now on. It keeps
 * its rooms, messages, labels and role. An admin of any workspace the account is in may do it. An account that has the
 * address but was never in an organisation or a room, made when the person signed in with it before being given it,
 * is deleted so the address is free.
 */
const addEmailToManagedAccount = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, userId, email }: AddEmailToManagedAccount,
) => {
  // Held, so two admins giving it an address at once can't both turn it
  await trx.selectFrom('app.user').select('id').where('id', '=', userId).forUpdate().executeTakeFirst()
  await findManagedAccountOrFail(trx, actor, { organisationId, userId })
  const newEmail = normaliseEmail(email)

  const holder = await trx
    .selectFrom('app.user')
    .select('id')
    .where('email', '=', newEmail)
    .forUpdate()
    .executeTakeFirst()
  if (holder) {
    const [membership, roomMembership] = await Promise.all([
      trx.selectFrom('sync.organisation_member').select('user_id').where('user_id', '=', holder.id).executeTakeFirst(),
      trx.selectFrom('sync.room_member').select('user_id').where('user_id', '=', holder.id).executeTakeFirst(),
    ])
    if (membership || roomMembership) throw new EmailTakenError()
    await deleteAccount(trx, { userId: holder.id })
  }

  // The address is for signing in now, so the one kept only for the email of unread messages goes
  await trx
    .updateTable('app.user')
    .set({ email: newEmail, digest_email: null, updated_at: new Date() })
    .where('id', '=', userId)
    .execute()
    .catch((error: unknown) => {
      // Two accounts can be given the same address at once, and both pass the check above
      if (isUniqueViolation(error, 'user_email_unique')) throw new EmailTakenError()
      throw error
    })
  await trx
    .updateTable('sync.organisation_member')
    .set({ managed: false, username: null, updated_at: new Date() })
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    .execute()
  await trx.deleteFrom('app.password_credential').where('user_id', '=', userId).execute()
  await trx
    .updateTable('app.session')
    .set({ revoked_at: new Date() })
    .where('user_id', '=', userId)
    .where('revoked_at', 'is', null)
    .execute()

  await projectUserProfile(trx, userId)
  await projectPendingInvites(trx, newEmail)

  await enqueue(trx, sendEmailJob, {
    to: newEmail,
    subject: 'You can sign in to Jalwa with this address',
    text: 'Your organisation added this email address to your Jalwa account. From now on, sign in with it: type it on the sign-in screen and we email you a code. Your username and password no longer work.',
  })

  await recordAuditEvent(trx, {
    organisationId,
    actorUserId: actor.userId,
    action: 'member.add_email',
    subjectType: 'user',
    subjectId: userId,
  })
}

export default addEmailToManagedAccount
