import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'

/**
 * Sets how long the archive keeps what edited, deleted and removed messages said, and their files. Shortening it
 * removes what is now too old at the next hourly run.
 */
const setArchiveRetention = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, days }: { organisationId: string; days: number },
) => {
  assertCan(actor, 'organisation.edit', { type: 'organisation', organisationId })

  const updated = await trx
    .updateTable('app.organisation')
    .set({ archive_retention_days: days, updated_at: new Date() })
    .where('id', '=', organisationId)
    .where('deleted_at', 'is', null)
    .returning('archive_retention_days')
    .executeTakeFirst()
  if (!updated) throw new NotFoundError('organisation')

  await recordAuditEvent(trx, {
    organisationId,
    workspaceId: null,
    actorUserId: actor.userId,
    action: 'organisation.set_archive_retention',
    subjectType: 'organisation',
    subjectId: organisationId,
    details: { days },
  })

  return updated
}

export default setArchiveRetention
