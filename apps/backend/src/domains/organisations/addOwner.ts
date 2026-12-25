import type { Actor } from '@jalwa/shared/permissions/Actor'
import { MemberStatus, OrganisationRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import CannotRunWorkspaceError from '../../errors/CannotRunWorkspaceError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'
import assertCanRunWorkspace from '../members/assertCanRunWorkspace.ts'
import addOwnersToWorkspace from '../workspaces/addOwnersToWorkspace.ts'
import lockOrganisation from './lockOrganisation.ts'

type AddOwner = {
  organisationId: string
  userId: string
}

// Makes a member of the organisation an owner, which makes them an admin of every workspace in it
const addOwner = async (trx: Transaction<Database>, actor: Actor, { organisationId, userId }: AddOwner) => {
  assertCan(actor, 'organisation.manage_owners', { type: 'organisation', organisationId })
  await lockOrganisation(trx, organisationId)

  // A suspended member cannot be made an owner, since they have no access to give it to
  const updated = await trx
    .updateTable('sync.organisation_member')
    .set({ role: OrganisationRole.owner, updated_at: new Date() })
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    .where('status', '=', MemberStatus.active)
    .returning('managed')
    .executeTakeFirst()
  if (!updated) throw new NotFoundError('member')
  // Admins of a workspace a managed account is in can reset its password, so they could take over an owner's
  if (updated.managed) throw new CannotRunWorkspaceError('An account your organisation manages can’t be an owner.')
  await assertCanRunWorkspace(trx, { organisationId, userId })

  const workspaces = await trx
    .selectFrom('app.workspace')
    .select('id')
    .where('organisation_id', '=', organisationId)
    .where('deleted_at', 'is', null)
    .execute()

  for (const workspace of workspaces) {
    await addOwnersToWorkspace(trx, { workspaceId: workspace.id, organisationId, userIds: [userId] })
  }

  await recordAuditEvent(trx, {
    organisationId,
    actorUserId: actor.userId,
    action: 'organisation.add_owner',
    subjectType: 'user',
    subjectId: userId,
  })
}

export default addOwner
