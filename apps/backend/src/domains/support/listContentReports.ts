import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'

const REPORTS_PAGE_SIZE = 100

// Reports about admins' messages, newest first, for the organisation's owners. Read over HTTP, never synced.
const listContentReports = async (
  db: DatabaseExecutor,
  actor: Actor,
  { organisationId }: { organisationId: string },
) => {
  if (!can(actor, 'organisation.manage_owners', { type: 'organisation', organisationId })) throw new ForbiddenError()

  return db
    .selectFrom('app.content_report')
    .selectAll()
    .where('organisation_id', '=', organisationId)
    .orderBy('created_at', 'desc')
    .limit(REPORTS_PAGE_SIZE)
    .execute()
}

export default listContentReports
