import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'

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
  const target = { type: 'workspace', organisationId: workspace.organisation_id, workspaceId } as const
  if (!can(actor, 'member.list', target) && !can(actor, 'workspace.edit', target)) throw new ForbiddenError()

  const supportPushesOff = await db
    .selectFrom('app.support_push_off')
    .select('user_id')
    .where('workspace_id', '=', workspaceId)
    .execute()

  return { ...workspace, support_pushes_off_user_ids: supportPushesOff.map((row) => row.user_id) }
}

export default readWorkspaceSettings
