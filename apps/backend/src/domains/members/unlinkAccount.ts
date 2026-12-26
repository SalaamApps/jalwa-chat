import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertReachesPerson from '../../permissions/assertReachesPerson.ts'
import assertCan from '../../permissions/assertCan.ts'
import projectThreadReaders from '../projections/projectThreadReaders.ts'
import reconcileRoomsOf from './reconcileRoomsOf.ts'

type UnlinkAccount = {
  workspaceId: string
  linkedUserId: string
}

/**
 * Ends a link. The main account leaves the rooms it was in only because of the linked account, and the linked
 * account stays where it is, now on its own.
 */
const unlinkAccount = async (
  trx: Transaction<Database>,
  actor: Actor,
  { workspaceId, linkedUserId }: UnlinkAccount,
) => {
  const member = await trx
    .selectFrom('sync.workspace_member')
    .select(['organisation_id', 'linked_to_user_id'])
    .where('workspace_id', '=', workspaceId)
    .where('user_id', '=', linkedUserId)
    .forUpdate()
    .executeTakeFirst()
  if (!member) throw new NotFoundError('member')

  assertCan(actor, 'member.link', { type: 'workspace', organisationId: member.organisation_id, workspaceId })
  await assertReachesPerson(trx, actor, { organisationId: member.organisation_id, workspaceId, userId: linkedUserId })
  if (!member.linked_to_user_id) return

  const mainUserId = member.linked_to_user_id
  await trx
    .updateTable('sync.workspace_member')
    .set({ linked_to_user_id: null, updated_at: new Date() })
    .where('workspace_id', '=', workspaceId)
    .where('user_id', '=', linkedUserId)
    .execute()

  await reconcileRoomsOf(trx, { workspaceId, userIds: [linkedUserId, mainUserId] })
  await projectThreadReaders(trx, { workspaceId, userIds: [mainUserId] })

  await recordAuditEvent(trx, {
    organisationId: member.organisation_id,
    workspaceId,
    actorUserId: actor.userId,
    action: 'member.unlink_account',
    subjectType: 'user',
    subjectId: linkedUserId,
    details: { mainUserId },
  })
}

export default unlinkAccount
