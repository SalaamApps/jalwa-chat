import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import CannotRemoveOwnerError from '../../errors/CannotRemoveOwnerError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'
import refreshWorkspaceAccess from '../workspaces/refreshWorkspaceAccess.ts'
import leaveOrganisationIfLastWorkspace from './leaveOrganisationIfLastWorkspace.ts'
import reconcileRoomsOf from './reconcileRoomsOf.ts'

type RemoveWorkspaceMember = {
  workspaceId: string
  userId: string
}

/**
 * Takes a person out of a workspace and every room in it. Their sources go, so coming back gives them only what they
 * are given again. Their linked accounts leave the same rooms in the same transaction, since a linked account is
 * never in a room without its main account. The links stay, so an admin can see them and link the accounts to
 * someone else.
 */
const removeWorkspaceMember = async (
  trx: Transaction<Database>,
  actor: Actor,
  { workspaceId, userId }: RemoveWorkspaceMember,
) => {
  const member = await trx
    .selectFrom('sync.workspace_member')
    .select(['organisation_id', 'via_ownership'])
    .where('workspace_id', '=', workspaceId)
    .where('user_id', '=', userId)
    .forUpdate()
    .executeTakeFirst()
  if (!member) throw new NotFoundError('member')

  const organisationId = member.organisation_id
  assertCan(actor, 'member.remove', { type: 'workspace', organisationId, workspaceId })
  if (member.via_ownership) throw new CannotRemoveOwnerError()

  const linkedAccounts = await trx
    .selectFrom('sync.workspace_member')
    .select('user_id')
    .where('workspace_id', '=', workspaceId)
    .where('linked_to_user_id', '=', userId)
    .execute()
  const affectedUserIds = [userId, ...linkedAccounts.map((linked) => linked.user_id)]

  await trx
    .deleteFrom('app.room_member_source')
    .where('user_id', '=', userId)
    .where('room_id', 'in', (eb) => eb.selectFrom('app.room').select('id').where('workspace_id', '=', workspaceId))
    .execute()

  await trx
    .deleteFrom('sync.workspace_member')
    .where('workspace_id', '=', workspaceId)
    .where('user_id', '=', userId)
    .execute()

  await reconcileRoomsOf(trx, { workspaceId, userIds: affectedUserIds })
  await refreshWorkspaceAccess(trx, { workspaceId, userIds: [userId] })
  await leaveOrganisationIfLastWorkspace(trx, { organisationId, userId })

  await recordAuditEvent(trx, {
    organisationId,
    workspaceId,
    actorUserId: actor.userId,
    action: 'member.remove',
    subjectType: 'user',
    subjectId: userId,
    details: { linkedAccountsAffected: linkedAccounts.length },
  })
}

export default removeWorkspaceMember
