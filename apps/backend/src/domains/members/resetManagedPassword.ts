import { hash } from '@node-rs/argon2'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import generateManagedPassword from '../accounts/generateManagedPassword.ts'

type ResetManagedPassword = {
  organisationId: string
  userId: string
}

/**
 * Gives a managed account a new password and signs it out everywhere. An admin of any workspace the account is in
 * may do it. Returns the new sign-in slip.
 */
const resetManagedPassword = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, userId }: ResetManagedPassword,
) => {
  const account = await trx
    .selectFrom('sync.organisation_member')
    .innerJoin('app.organisation', 'app.organisation.id', 'sync.organisation_member.organisation_id')
    .select(['sync.organisation_member.username', 'app.organisation.handle'])
    .where('sync.organisation_member.organisation_id', '=', organisationId)
    .where('sync.organisation_member.user_id', '=', userId)
    .where('sync.organisation_member.managed', '=', true)
    .executeTakeFirst()
  if (!account?.username) throw new NotFoundError('account')

  const workspaces = await trx
    .selectFrom('sync.workspace_member')
    .select('workspace_id')
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    .execute()
  const mayManage = workspaces.some((workspace) =>
    can(actor, 'member.manage_accounts', { type: 'workspace', organisationId, workspaceId: workspace.workspace_id }),
  )
  if (!mayManage) throw new ForbiddenError()

  const password = generateManagedPassword()
  await trx
    .updateTable('app.password_credential')
    .set({ password_hash: await hash(password), updated_at: new Date() })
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
