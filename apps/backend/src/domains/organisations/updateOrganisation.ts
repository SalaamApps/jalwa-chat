import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import isUniqueViolation from '../../database/isUniqueViolation.ts'
import type { Database } from '../../database/types.ts'
import HandleTakenError from '../../errors/HandleTakenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'

export type UpdateOrganisationPayload = {
  organisationId: string
  name?: string
  // Lowercase, as HandleSchema leaves it
  handle?: string
}

/**
 * Renames an organisation or changes its handle. Owners only. Managed accounts sign in with the new handle at once,
 * and the old one is free for another organisation. Sessions already signed in carry on. The name is copied onto
 * pending invites, so they change with it, and apps see both the next time they load /me.
 */
const updateOrganisation = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, name, handle }: UpdateOrganisationPayload,
) => {
  assertCan(actor, 'organisation.edit', { type: 'organisation', organisationId })

  const organisation = await trx
    .selectFrom('app.organisation')
    .selectAll()
    .where('id', '=', organisationId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!organisation) throw new NotFoundError('organisation')

  const changes = {
    ...(name !== undefined && name !== organisation.name ? { name } : {}),
    ...(handle !== undefined && handle !== organisation.handle ? { handle } : {}),
  }
  if (Object.keys(changes).length === 0) return organisation

  if (changes.handle) {
    const handleInUse = await trx
      .selectFrom('app.organisation')
      .select('id')
      .where('handle', '=', changes.handle)
      .executeTakeFirst()
    if (handleInUse) throw new HandleTakenError()
  }

  const updated = await trx
    .updateTable('app.organisation')
    .set({ ...changes, updated_at: new Date() })
    .where('id', '=', organisationId)
    .returningAll()
    .executeTakeFirstOrThrow()
    .catch((error: unknown) => {
      // Two organisations taking the same handle at once can both pass the check above
      if (isUniqueViolation(error, 'organisation_handle_unique')) throw new HandleTakenError()
      throw error
    })

  if (changes.name) {
    await trx
      .updateTable('sync.pending_invite')
      .set({ organisation_name: changes.name })
      .where('organisation_id', '=', organisationId)
      .execute()
  }

  await recordAuditEvent(trx, {
    organisationId,
    workspaceId: null,
    actorUserId: actor.userId,
    action: 'organisation.update',
    subjectType: 'organisation',
    subjectId: organisationId,
    details: { ...changes, ...(changes.handle ? { previousHandle: organisation.handle } : {}) },
  })

  return updated
}

export default updateOrganisation
