import type { Actor } from '@jalwa/shared/permissions/Actor'
import actionsOf from '@jalwa/shared/permissions/actionsOf'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import InvalidLinkError from '../../errors/InvalidLinkError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import NotInWorkspaceError from '../../errors/NotInWorkspaceError.ts'
import assertReachesPerson from '../../permissions/assertReachesPerson.ts'
import assertCan from '../../permissions/assertCan.ts'
import projectThreadReaders from '../projections/projectThreadReaders.ts'
import reconcileRoomsOf from './reconcileRoomsOf.ts'

type LinkAccount = {
  workspaceId: string
  linkedUserId: string
  mainUserId: string
}

/**
 * Links an account to a main account, such as a pupil's to a parent's. The main account joins every room the linked
 * account is in, now and later, in this transaction. A linked account has one main account, and a main account is
 * never linked itself, so links never chain.
 */
const linkAccount = async (
  trx: Transaction<Database>,
  actor: Actor,
  { workspaceId, linkedUserId, mainUserId }: LinkAccount,
) => {
  const workspace = await trx
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')

  assertCan(actor, 'member.link', { type: 'workspace', organisationId: workspace.organisation_id, workspaceId })
  if (linkedUserId === mainUserId) throw new InvalidLinkError()
  for (const userId of [linkedUserId, mainUserId]) {
    await assertReachesPerson(trx, actor, { organisationId: workspace.organisation_id, workspaceId, userId })
  }

  const members = await trx
    .selectFrom('sync.workspace_member')
    .select(['user_id', 'role_actions', 'linked_to_user_id'])
    .where('workspace_id', '=', workspaceId)
    .where('user_id', 'in', [linkedUserId, mainUserId])
    .forUpdate()
    .execute()
  if (members.length !== 2) throw new NotInWorkspaceError()

  const linked = members.find((member) => member.user_id === linkedUserId)
  const main = members.find((member) => member.user_id === mainUserId)
  if (linked?.linked_to_user_id === mainUserId) return
  if (linked?.linked_to_user_id || main?.linked_to_user_id) throw new InvalidLinkError()
  // Someone who runs the workspace reads every room, so as a linked account they would read rooms without their main
  if (linked && actionsOf(linked.role_actions).has('room.read_all')) throw new InvalidLinkError()

  const linkedHasLinkedAccounts = await trx
    .selectFrom('sync.workspace_member')
    .select('id')
    .where('workspace_id', '=', workspaceId)
    .where('linked_to_user_id', '=', linkedUserId)
    .executeTakeFirst()
  if (linkedHasLinkedAccounts) throw new InvalidLinkError()

  await trx
    .updateTable('sync.workspace_member')
    .set({ linked_to_user_id: mainUserId, updated_at: new Date() })
    .where('workspace_id', '=', workspaceId)
    .where('user_id', '=', linkedUserId)
    .execute()

  await reconcileRoomsOf(trx, { workspaceId, userIds: [linkedUserId, mainUserId] })
  await projectThreadReaders(trx, { workspaceId, userIds: [mainUserId] })

  await recordAuditEvent(trx, {
    organisationId: workspace.organisation_id,
    workspaceId,
    actorUserId: actor.userId,
    action: 'member.link_account',
    subjectType: 'user',
    subjectId: linkedUserId,
    details: { mainUserId },
  })
}

export default linkAccount
