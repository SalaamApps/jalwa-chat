import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import assertCan from '../../permissions/assertCan.ts'
import lockOrganisation from '../organisations/lockOrganisation.ts'
import addOwnersToWorkspace from './addOwnersToWorkspace.ts'

export type CreateWorkspace = {
  organisationId: string
  name: string
  timeZone: string
}

const createWorkspace = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, name, timeZone }: CreateWorkspace,
) => {
  assertCan(actor, 'workspace.create', { type: 'organisation', organisationId })
  await lockOrganisation(trx, organisationId)

  const workspace = await trx
    .insertInto('app.workspace')
    .values({ organisation_id: organisationId, name, time_zone: timeZone })
    .returningAll()
    .executeTakeFirstOrThrow()

  await addOwnersToWorkspace(trx, { workspaceId: workspace.id, organisationId })

  await recordAuditEvent(trx, {
    organisationId,
    workspaceId: workspace.id,
    actorUserId: actor.userId,
    action: 'workspace.create',
    subjectType: 'workspace',
    subjectId: workspace.id,
  })

  return workspace
}

export default createWorkspace
