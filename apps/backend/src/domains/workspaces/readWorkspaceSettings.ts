import type { Actor } from '@jalwa/shared/permissions/Actor'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'

// A workspace's settings as they are now, for the page its admins change them on
const readWorkspaceSettings = async (db: DatabaseExecutor, actor: Actor, { workspaceId }: { workspaceId: string }) => {
  const workspace = await db
    .selectFrom('app.workspace')
    .select([
      'id',
      'organisation_id',
      'name',
      'time_zone',
      'quiet_hours_start',
      'quiet_hours_end',
      'admins_hold_all',
      'support_enabled',
    ])
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  assertCan(actor, 'member.list', { type: 'workspace', organisationId: workspace.organisation_id, workspaceId })

  return workspace
}

export default readWorkspaceSettings
