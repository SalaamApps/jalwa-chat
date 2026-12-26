import type { Actor } from '@jalwa/shared/permissions/Actor'
import { getOrganisationRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import { OrganisationRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'
import projectWorkspaceRoles from '../projections/projectWorkspaceRoles.ts'
import lockOrganisation from './lockOrganisation.ts'

type RemoveOwner = {
  organisationId: string
  userId: string
}

/**
 * Makes an owner a member of the organisation again. They stay an admin of each workspace, where their role can then
 * be changed. Nobody can do it to themselves, so whoever does it is still an owner after, and there is always one.
 */
const removeOwner = async (trx: Transaction<Database>, actor: Actor, { organisationId, userId }: RemoveOwner) => {
  assertCan(actor, 'organisation.manage_owners', { type: 'organisation', organisationId })
  if (userId === actor.userId) throw new ForbiddenError()
  await lockOrganisation(trx, organisationId)

  const owners = await trx
    .selectFrom('sync.organisation_member')
    .select('user_id')
    .where('organisation_id', '=', organisationId)
    .where('role', 'in', getOrganisationRolesAllowing('organisation.manage_owners'))
    .execute()
  const ownerUserIds = new Set(owners.map((owner) => owner.user_id))
  // Two owners can remove each other at once. The second waits for the lock, and is no longer an owner by then
  if (!ownerUserIds.has(actor.userId)) throw new ForbiddenError()
  if (!ownerUserIds.has(userId)) throw new NotFoundError('owner')

  await trx
    .updateTable('sync.organisation_member')
    .set({ role: OrganisationRole.member, updated_at: new Date() })
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    .execute()
  await trx
    .updateTable('sync.workspace_member')
    .set({ via_ownership: false, updated_at: new Date() })
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    .execute()
  await projectWorkspaceRoles(trx, { organisationId, userIds: [userId] })

  await recordAuditEvent(trx, {
    organisationId,
    actorUserId: actor.userId,
    action: 'organisation.remove_owner',
    subjectType: 'user',
    subjectId: userId,
  })
}

export default removeOwner
