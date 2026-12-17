import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import assertCan from '../../permissions/assertCan.ts'
import lockOrganisation from '../organisations/lockOrganisation.ts'
import addOwnersToWorkspace from './addOwnersToWorkspace.ts'

// A new workspace's nights, when nothing but @important pushes, until its admins change them
const DEFAULT_QUIET_HOURS = { start: '22:00', end: '07:00' }

export type CreateWorkspace = {
  organisationId: string
  name: string
  timeZone: string
  // Null for none
  quietHours?: { start: string; end: string } | null
}

const createWorkspace = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, name, timeZone, quietHours = DEFAULT_QUIET_HOURS }: CreateWorkspace,
) => {
  assertCan(actor, 'workspace.create', { type: 'organisation', organisationId })
  await lockOrganisation(trx, organisationId)

  const workspace = await trx
    .insertInto('app.workspace')
    .values({
      organisation_id: organisationId,
      name,
      time_zone: timeZone,
      quiet_hours_start: quietHours?.start ?? null,
      quiet_hours_end: quietHours?.end ?? null,
    })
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
