import { OrganisationRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import isUniqueViolation from '../../database/isUniqueViolation.ts'
import type { Database } from '../../database/types.ts'
import ExternalIdTakenError from '../../errors/ExternalIdTakenError.ts'
import HandleTakenError from '../../errors/HandleTakenError.ts'
import createBuiltInRoles from '../roles/createBuiltInRoles.ts'
import loadActor from '../../permissions/loadActor.ts'
import createWorkspace from '../workspaces/createWorkspace.ts'

type CreateOrganisation = {
  ownerUserId: string
  name: string
  handle: string
  externalId?: string | null
  workspace: {
    name: string
    timeZone: string
  }
}

/**
 * Makes an organisation with its first owner and first workspace. Called by open sign-up and by the provisioning API,
 * which check who may call it, so it checks no permission itself.
 */
const createOrganisation = async (
  trx: Transaction<Database>,
  { ownerUserId, name, handle, externalId = null, workspace }: CreateOrganisation,
) => {
  const handleInUse = await trx
    .selectFrom('app.organisation')
    .select('id')
    .where('handle', '=', handle)
    .executeTakeFirst()
  if (handleInUse) throw new HandleTakenError()

  const organisation = await trx
    .insertInto('app.organisation')
    .values({ name, handle, external_id: externalId })
    .returningAll()
    .executeTakeFirstOrThrow()
    .catch((error: unknown) => {
      // Two requests for the same handle can both pass the check above
      if (isUniqueViolation(error, 'organisation_handle_unique')) throw new HandleTakenError()
      if (isUniqueViolation(error, 'organisation_external_id_unique')) throw new ExternalIdTakenError()
      throw error
    })

  await createBuiltInRoles(trx, organisation.id)
  await trx
    .insertInto('sync.organisation_member')
    .values({ organisation_id: organisation.id, user_id: ownerUserId, role: OrganisationRole.owner })
    .execute()

  await recordAuditEvent(trx, {
    organisationId: organisation.id,
    actorUserId: ownerUserId,
    action: 'organisation.create',
    subjectType: 'organisation',
    subjectId: organisation.id,
  })

  const owner = await loadActor(trx, ownerUserId)
  const firstWorkspace = await createWorkspace(trx, owner, { organisationId: organisation.id, ...workspace })

  return { organisation, workspace: firstWorkspace }
}

export default createOrganisation
