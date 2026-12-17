import { hash } from '@node-rs/argon2'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import generateManagedPassword from '../accounts/generateManagedPassword.ts'
import findManagedAccountOrFail from './findManagedAccountOrFail.ts'

type ResetManagedPassword = {
  organisationId: string
  userId: string
}

/**
 * Gives a managed account a new password, which it replaces with its own at its next sign-in, and signs it out
 * everywhere. An admin of any workspace the account is in
 * may do it. Returns the new sign-in slip.
 */
const resetManagedPassword = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, userId }: ResetManagedPassword,
) => {
  const account = await findManagedAccountOrFail(trx, actor, { organisationId, userId })

  const password = generateManagedPassword()
  await trx
    .updateTable('app.password_credential')
    .set({ password_hash: await hash(password), must_change: true, updated_at: new Date() })
    .where('user_id', '=', userId)
    .execute()
  await trx
    .updateTable('app.session')
    .set({ revoked_at: new Date() })
    .where('user_id', '=', userId)
    .where('revoked_at', 'is', null)
    .execute()

  await recordAuditEvent(trx, {
    organisationId,
    actorUserId: actor.userId,
    action: 'member.reset_password',
    subjectType: 'user',
    subjectId: userId,
  })

  return { slip: { organisation: account.handle, username: account.username, password } }
}

export default resetManagedPassword
