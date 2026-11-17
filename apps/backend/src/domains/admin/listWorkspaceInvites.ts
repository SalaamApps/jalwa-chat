import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'

// A workspace's pending invites, for the admins who send them
const listWorkspaceInvites = async (db: DatabaseExecutor, actor: Actor, { workspaceId }: { workspaceId: string }) => {
  const workspace = await db
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  if (!can(actor, 'member.invite', { type: 'workspace', organisationId: workspace.organisation_id, workspaceId })) {
    throw new ForbiddenError()
  }

  return db
    .selectFrom('app.invite')
    .select(['id', 'email', 'role', 'member_expires_at', 'invited_by_user_id', 'created_at', 'expires_at'])
    .where('workspace_id', '=', workspaceId)
    .where('accepted_at', 'is', null)
    .where('revoked_at', 'is', null)
    .where('expires_at', '>', new Date())
    .orderBy('created_at', 'desc')
    .execute()
}

export default listWorkspaceInvites
