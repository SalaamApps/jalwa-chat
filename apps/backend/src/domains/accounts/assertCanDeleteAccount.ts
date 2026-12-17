import { getOrganisationRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import LastOwnerError from '../../errors/LastOwnerError.ts'
import ManagedAccountError from '../../errors/ManagedAccountError.ts'

const OWNER_ROLES = getOrganisationRolesAllowing('organisation.manage_owners')

/**
 * Refuses to delete a managed account, which belongs to its organisation, and the last owner of an organisation, which
 * would be left with nobody to run it. Holds their organisations and memberships until the transaction ends, so two
 * owners leaving at once can't each count on the other. Returns their memberships, for the audit log.
 */
const assertCanDeleteAccount = async (trx: Transaction<Database>, userId: string) => {
  // Held before reading the other owners. Not against new rows that name the organisation, so nobody else there waits
  await trx
    .selectFrom('app.organisation')
    .select('id')
    .where('id', 'in', (eb) =>
      eb.selectFrom('sync.organisation_member').select('organisation_id').where('user_id', '=', userId),
    )
    .orderBy('id')
    .forNoKeyUpdate()
    .execute()

  const memberships = await trx
    .selectFrom('sync.organisation_member')
    .select(['organisation_id', 'role', 'managed'])
    .where('user_id', '=', userId)
    .forUpdate()
    .execute()

  if (memberships.some((membership) => membership.managed)) throw new ManagedAccountError()

  const ownedOrganisationIds = memberships
    .filter((membership) => OWNER_ROLES.includes(membership.role))
    .map((membership) => membership.organisation_id)
  if (ownedOrganisationIds.length === 0) return memberships

  const otherOwners = await trx
    .selectFrom('sync.organisation_member')
    .select('organisation_id')
    .where('organisation_id', 'in', ownedOrganisationIds)
    .where('user_id', '!=', userId)
    .where('role', 'in', OWNER_ROLES)
    .execute()
  const organisationsWithAnotherOwner = new Set(otherOwners.map((owner) => owner.organisation_id))
  if (ownedOrganisationIds.some((organisationId) => !organisationsWithAnotherOwner.has(organisationId))) {
    throw new LastOwnerError()
  }
  return memberships
}

export default assertCanDeleteAccount
