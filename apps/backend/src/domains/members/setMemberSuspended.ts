import type { Actor } from '@jalwa/shared/permissions/Actor'
import { getOrganisationRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import { MemberStatus } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'
import refreshWorkspaceAccess from '../workspaces/refreshWorkspaceAccess.ts'
import reconcileRoomsOf from './reconcileRoomsOf.ts'

type SetMemberSuspended = {
  organisationId: string
  userId: string
  suspended: boolean
}

/**
 * Suspends a person across the organisation, or lets them back in. A suspended person keeps their history and their
 * sources but loses every projected row, so their devices stop receiving the organisation's rooms. Letting them back
 * in rebuilds what they had. Their sessions stay, since they may be in other organisations.
 */
const setMemberSuspended = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, userId, suspended }: SetMemberSuspended,
) => {
  assertCan(actor, 'member.suspend', { type: 'organisation', organisationId })
  if (userId === actor.userId) throw new ForbiddenError()

  const status = suspended ? MemberStatus.suspended : MemberStatus.active
  const updated = await trx
    .updateTable('sync.organisation_member')
    .set({ status, updated_at: new Date() })
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    // An owner is never suspended, so two owners cannot suspend each other and leave the organisation with none
    .where('role', 'not in', getOrganisationRolesAllowing('organisation.manage_owners'))
    .executeTakeFirst()
  if (updated.numUpdatedRows === 0n) throw new NotFoundError('member')

  const workspaces = await trx
    .selectFrom('sync.workspace_member')
    .select('workspace_id')
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    .orderBy('workspace_id')
    .execute()

  for (const { workspace_id: workspaceId } of workspaces) {
    const linkedAccounts = await trx
      .selectFrom('sync.workspace_member')
      .select('user_id')
      .where('workspace_id', '=', workspaceId)
      .where('linked_to_user_id', '=', userId)
      .execute()

    await reconcileRoomsOf(trx, { workspaceId, userIds: [userId, ...linkedAccounts.map((linked) => linked.user_id)] })
    await refreshWorkspaceAccess(trx, { workspaceId, userIds: [userId] })
  }

  await recordAuditEvent(trx, {
    organisationId,
    actorUserId: actor.userId,
    action: suspended ? 'member.suspend' : 'member.unsuspend',
    subjectType: 'user',
    subjectId: userId,
  })
}

export default setMemberSuspended
