import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import InviteUnavailableError from '../../errors/InviteUnavailableError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import joinWorkspace from './joinWorkspace.ts'
import projectPendingInvites from './projectPendingInvites.ts'

type AcceptInvite = {
  userId: string
  inviteId: string
}

/**
 * Accepts an invite sent to the signed-in person's email address. The invite works once. An invite to another
 * address is answered as if it did not exist.
 */
const acceptInvite = async (trx: Transaction<Database>, { userId, inviteId }: AcceptInvite) => {
  const user = await trx
    .selectFrom('app.user')
    .select('email')
    .where('id', '=', userId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()

  const invite = await trx
    .selectFrom('app.invite')
    .selectAll()
    .where('id', '=', inviteId)
    .forUpdate()
    .executeTakeFirst()

  if (!invite || !user?.email || invite.email !== user.email) throw new NotFoundError('invite')
  if (invite.accepted_at || invite.revoked_at) throw new InviteUnavailableError()
  if (invite.expires_at.getTime() <= Date.now()) throw new InviteUnavailableError()
  if (invite.member_expires_at && invite.member_expires_at.getTime() <= Date.now()) throw new InviteUnavailableError()

  const workspace = await trx
    .selectFrom('app.workspace')
    .innerJoin('app.organisation', 'app.organisation.id', 'app.workspace.organisation_id')
    .select('app.workspace.id')
    .where('app.workspace.id', '=', invite.workspace_id)
    .where('app.workspace.deleted_at', 'is', null)
    .where('app.organisation.deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new InviteUnavailableError()

  const roomRows = await trx
    .selectFrom('app.invite_room')
    .innerJoin('app.room', 'app.room.id', 'app.invite_room.room_id')
    .select('app.invite_room.room_id')
    .where('app.invite_room.invite_id', '=', inviteId)
    .where('app.room.deleted_at', 'is', null)
    .execute()

  await joinWorkspace(trx, {
    organisationId: invite.organisation_id,
    workspaceId: invite.workspace_id,
    userId,
    role: invite.role,
    expiresAt: invite.member_expires_at,
    roomIds: roomRows.map((row) => row.room_id),
    addedByUserId: invite.invited_by_user_id,
  })

  await trx
    .updateTable('app.invite')
    .set({ accepted_at: new Date(), accepted_by_user_id: userId })
    .where('id', '=', inviteId)
    .execute()
  await projectPendingInvites(trx, invite.email)

  await recordAuditEvent(trx, {
    organisationId: invite.organisation_id,
    workspaceId: invite.workspace_id,
    actorUserId: userId,
    action: 'member.accept_invite',
    subjectType: 'invite',
    subjectId: inviteId,
  })

  return { workspaceId: invite.workspace_id, organisationId: invite.organisation_id }
}

export default acceptInvite
