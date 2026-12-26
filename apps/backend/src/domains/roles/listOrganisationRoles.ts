import type { Actor } from '@jalwa/shared/permissions/Actor'
import { sql } from 'kysely'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import assertCan from '../../permissions/assertCan.ts'
import selectRoles from './selectRoles.ts'

/**
 * The organisation's roles for its owners to change, each with how many people have it in any workspace. Owners hold
 * the admin role through their ownership, so they aren't counted.
 */
const listOrganisationRoles = async (
  db: DatabaseExecutor,
  actor: Actor,
  { organisationId }: { organisationId: string },
) => {
  assertCan(actor, 'role.manage', { type: 'organisation', organisationId })

  return selectRoles(db, organisationId)
    .select((eb) =>
      eb
        .selectFrom('sync.workspace_member')
        .select(sql<number>`count(DISTINCT user_id)::int`.as('count'))
        .whereRef('sync.workspace_member.role_id', '=', 'app.role.id')
        .where('sync.workspace_member.via_ownership', '=', false)
        .as('people_count'),
    )
    .execute()
}

export default listOrganisationRoles
