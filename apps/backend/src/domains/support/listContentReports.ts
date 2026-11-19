import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'

const REPORTS_PAGE_SIZE = 100

// Reports about admins' messages, newest first, with who and where, for the organisation's owners. Names come with
// them, since a report can be from a workspace the owner's device holds no rows of. Read over HTTP, never synced.
const listContentReports = async (
  db: DatabaseExecutor,
  actor: Actor,
  { organisationId }: { organisationId: string },
) => {
  if (!can(actor, 'organisation.manage_owners', { type: 'organisation', organisationId })) throw new ForbiddenError()

  return db
    .selectFrom('app.content_report')
    .innerJoin('app.room', 'app.room.id', 'app.content_report.room_id')
    .innerJoin('app.workspace', 'app.workspace.id', 'app.content_report.workspace_id')
    .innerJoin('app.user as reporter', 'reporter.id', 'app.content_report.reporter_user_id')
    .innerJoin('app.user as reported', 'reported.id', 'app.content_report.reported_user_id')
    .selectAll('app.content_report')
    .select([
      'app.room.name as room_name',
      'app.workspace.name as workspace_name',
      'reporter.name as reporter_name',
      'reported.name as reported_name',
    ])
    .where('app.content_report.organisation_id', '=', organisationId)
    .orderBy('app.content_report.created_at', 'desc')
    .limit(REPORTS_PAGE_SIZE)
    .execute()
}

export default listContentReports
