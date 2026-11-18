import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'
import projectPendingInvites from './projectPendingInvites.ts'

// Withdraws an invite that has not been accepted. Withdrawing one twice changes nothing.
const revokeInvite = async (trx: Transaction<Database>, actor: Actor, { inviteId }: { inviteId: string }) => {
  const invite = await trx.selectFrom('app.invite').selectAll().where('id', '=', inviteId).executeTakeFirst()
  if (!invite) throw new NotFoundError('invite')

  assertCan(actor, 'member.invite', {
    type: 'workspace',
    organisationId: invite.organisation_id,
    workspaceId: invite.workspace_id,
  })

  if (invite.accepted_at || invite.revoked_at) return

  await trx.updateTable('app.invite').set({ revoked_at: new Date() }).where('id', '=', inviteId).execute()
  await projectPendingInvites(trx, invite.email)

  await recordAuditEvent(trx, {
    organisationId: invite.organisation_id,
    workspaceId: invite.workspace_id,
    actorUserId: actor.userId,
    action: 'member.revoke_invite',
    subjectType: 'invite',
    subjectId: inviteId,
  })
}

export default revokeInvite
