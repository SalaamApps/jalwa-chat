import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import selectRoles from './selectRoles.ts'

/**
 * The roles of a workspace's organisation, for whoever lists or invites its people to choose among. The built-ins
 * come first. The apps offer those `mayGiveRole` allows; the backend checks it again.
 */
const listWorkspaceRoles = async (db: DatabaseExecutor, actor: Actor, { workspaceId }: { workspaceId: string }) => {
  const workspace = await db
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  const target = { type: 'workspace', organisationId: workspace.organisation_id, workspaceId } as const
  if (!can(actor, 'member.list', target) && !can(actor, 'member.invite', target)) throw new ForbiddenError()

  return selectRoles(db, workspace.organisation_id).execute()
}

export default listWorkspaceRoles
