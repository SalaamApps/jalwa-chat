import { getOrganisationRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import { MemberStatus } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

type LeaveOrganisationIfLastWorkspace = {
  organisationId: string
  userId: string
}

/**
 * Removes a person's organisation membership once they are in none of its workspaces. An owner keeps theirs, and so
 * does a suspended member, so the suspension is remembered if they are invited again.
 */
const leaveOrganisationIfLastWorkspace = async (
  trx: Transaction<Database>,
  { organisationId, userId }: LeaveOrganisationIfLastWorkspace,
) => {
  const remaining = await trx
    .selectFrom('sync.workspace_member')
    .select('id')
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    .executeTakeFirst()
  if (remaining) return

  // Labels are part of what someone had, so coming back gives them only what they are given again
  await trx
    .deleteFrom('app.person_label')
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    .execute()

  await trx
    .deleteFrom('sync.organisation_member')
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    .where('status', '=', MemberStatus.active)
    .where('role', 'not in', getOrganisationRolesAllowing('organisation.manage_owners'))
    .execute()
}

export default leaveOrganisationIfLastWorkspace
