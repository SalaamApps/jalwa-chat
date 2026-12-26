import { LabelSelection } from '@jalwa/shared/labels'
import { RoomHistory } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import InviteUnavailableError from '../../errors/InviteUnavailableError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import projectAdminPersonLabels from '../labels/projectAdminPersonLabels.ts'
import projectMemberLabelIds from '../labels/projectMemberLabelIds.ts'
import syncPersonLabelRooms from '../labels/syncPersonLabelRooms.ts'
import inviteRoleId from '../roles/inviteRoleId.ts'
import joinWorkspace from './joinWorkspace.ts'
import projectPendingInvites from './projectPendingInvites.ts'

type AcceptInvite = {
  userId: string
  inviteId: string
}

/**
 * Accepts an invite sent to the signed-in person's email address, with its rooms and labels. A label archived since
 * the invite was sent is left out, as is one from a group that takes one where the person already has a label. The invite works once. An invite to another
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
    .select(inviteRoleId.as('given_role_id'))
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

  // Labels go on first, so the member rows joining makes carry them and the rooms they fill here come with it
  const labels = await trx
    .insertInto('app.person_label')
    .columns(['organisation_id', 'user_id', 'label_id'])
    .expression((eb) =>
      eb
        .selectFrom('app.invite_label')
        .innerJoin('sync.label', 'sync.label.id', 'app.invite_label.label_id')
        .leftJoin('sync.label_group', 'sync.label_group.id', 'sync.label.group_id')
        .select((eb) => [eb.val(invite.organisation_id).as('organisation_id'), eb.val(userId).as('user_id')])
        .select('app.invite_label.label_id')
        .where('app.invite_label.invite_id', '=', inviteId)
        .where('sync.label.archived_at', 'is', null)
        // A group that takes one keeps the label the person already has from it
        .where((eb) =>
          eb.or([
            eb('sync.label_group.selection', 'is distinct from', LabelSelection.one),
            eb.not(
              eb.exists(
                eb
                  .selectFrom('app.person_label as held')
                  .innerJoin('sync.label as held_label', 'held_label.id', 'held.label_id')
                  .select('held.label_id')
                  .where('held.user_id', '=', userId)
                  .whereRef('held_label.group_id', '=', 'sync.label.group_id'),
              ),
            ),
          ]),
        ),
    )
    .onConflict((conflict) => conflict.columns(['label_id', 'user_id']).doNothing())
    .returning('label_id')
    .execute()

  await joinWorkspace(trx, {
    organisationId: invite.organisation_id,
    workspaceId: invite.workspace_id,
    userId,
    role: invite.role,
    roleId: invite.given_role_id,
    expiresAt: invite.member_expires_at,
    roomIds: roomRows.map((row) => row.room_id),
    roomHistory: invite.rooms_from_joining ? RoomHistory.fromJoining : RoomHistory.full,
    addedByUserId: invite.invited_by_user_id,
  })

  // An organisation's label also shows, and fills rooms, in the other workspaces they are in
  if (labels.length > 0) {
    await projectMemberLabelIds(trx, { organisationId: invite.organisation_id, userIds: [userId] })
    await projectAdminPersonLabels(trx, { organisationId: invite.organisation_id, userIds: [userId] })
    await syncPersonLabelRooms(trx, { organisationId: invite.organisation_id, userId })
  }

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
