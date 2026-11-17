import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'

type SetOrganisationReadOnly = {
  organisationId: string
  readOnly: boolean
}

/**
 * Makes an organisation read-only, or writable again. Everything can still be read and nobody is signed out, but
 * nothing new can be written and nothing is deleted. The time is copied onto every member's own organisation row, so
 * the app can say why and grey out the composer. Making it read-only again keeps the first time, which the grace
 * period for offline devices counts from.
 */
const setOrganisationReadOnly = async (
  trx: Transaction<Database>,
  { organisationId, readOnly }: SetOrganisationReadOnly,
) => {
  const organisation = await trx
    .selectFrom('app.organisation')
    .select('read_only_at')
    .where('id', '=', organisationId)
    .where('deleted_at', 'is', null)
    .forUpdate()
    .executeTakeFirst()
  if (!organisation) throw new NotFoundError('organisation')

  const readOnlyAt = readOnly ? (organisation.read_only_at ?? new Date()) : null
  if ((organisation.read_only_at?.getTime() ?? null) === (readOnlyAt?.getTime() ?? null)) return readOnlyAt

  await trx
    .updateTable('app.organisation')
    .set({ read_only_at: readOnlyAt, updated_at: new Date() })
    .where('id', '=', organisationId)
    .execute()
  await trx
    .updateTable('sync.organisation_member')
    .set({ organisation_read_only_at: readOnlyAt })
    .where('organisation_id', '=', organisationId)
    .execute()

  await recordAuditEvent(trx, {
    organisationId,
    actorUserId: null,
    action: readOnly ? 'organisation.make_read_only' : 'organisation.make_writable',
    subjectType: 'organisation',
    subjectId: organisationId,
  })

  return readOnlyAt
}

export default setOrganisationReadOnly
