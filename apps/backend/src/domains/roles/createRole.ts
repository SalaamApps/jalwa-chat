import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { RoleReach } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import isUniqueViolation from '../../database/isUniqueViolation.ts'
import type { Database } from '../../database/types.ts'
import RoleNameTakenError from '../../errors/RoleNameTakenError.ts'
import assertCan from '../../permissions/assertCan.ts'

export type RoleInput = {
  name: string
  // Only workspace and room actions, and a role that reads every room reaches the whole workspace: the route checks
  actions: string[]
  reach: RoleReach
}

// A role of the organisation's own, which its owners and those whose role holds all it allows can then give
const createRole = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, name, actions, reach }: RoleInput & { organisationId: string },
) => {
  assertCan(actor, 'role.manage', { type: 'organisation', organisationId })

  const role = await trx
    .insertInto('app.role')
    .values({ organisation_id: organisationId, name, actions, reach })
    .returning(['id', 'name', 'built_in', 'actions', 'reach'])
    .executeTakeFirstOrThrow()
    .catch((error: unknown) => {
      if (isUniqueViolation(error, 'role_name_unique')) throw new RoleNameTakenError()
      throw error
    })

  await recordAuditEvent(trx, {
    organisationId,
    actorUserId: actor.userId,
    action: 'role.create',
    subjectType: 'role',
    subjectId: role.id,
    details: { actions, reach },
  })

  return role
}

export default createRole
