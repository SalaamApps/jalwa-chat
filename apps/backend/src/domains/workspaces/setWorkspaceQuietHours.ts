import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'

type SetWorkspaceQuietHours = {
  workspaceId: string
  // As HH:MM in the workspace's time zone. Both null turns quiet hours off.
  start: string | null
  end: string | null
}

/**
 * Sets the hours when nothing but @important pushes to the workspace's members and no reminder goes out, such as a
 * school's nights. Each person's own quiet hours apply as well.
 */
const setWorkspaceQuietHours = async (
  trx: Transaction<Database>,
  actor: Actor,
  { workspaceId, start, end }: SetWorkspaceQuietHours,
) => {
  const workspace = await trx
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  assertCan(actor, 'workspace.edit', { type: 'workspace', organisationId: workspace.organisation_id, workspaceId })

  await trx
    .updateTable('app.workspace')
    .set({ quiet_hours_start: start, quiet_hours_end: end, updated_at: new Date() })
    .where('id', '=', workspaceId)
    .execute()

  await recordAuditEvent(trx, {
    organisationId: workspace.organisation_id,
    workspaceId,
    actorUserId: actor.userId,
    action: 'workspace.set_quiet_hours',
    subjectType: 'workspace',
    subjectId: workspaceId,
    details: { start, end },
  })
}

export default setWorkspaceQuietHours
