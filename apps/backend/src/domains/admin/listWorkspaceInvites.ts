import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import { sql } from 'kysely'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import inviteRoleId from '../roles/inviteRoleId.ts'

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
    .leftJoin('app.role', (join) => join.on(sql<boolean>`app.role.id = ${inviteRoleId}`))
    .select([
      'app.invite.id',
      'app.invite.email',
      'app.invite.role',
      'app.role.id as role_id',
      'app.role.name as role_name',
      'app.invite.member_expires_at',
      'app.invite.invited_by_user_id',
      'app.invite.created_at',
      'app.invite.expires_at',
    ])
    .where('app.invite.workspace_id', '=', workspaceId)
    .where('app.invite.accepted_at', 'is', null)
    .where('app.invite.revoked_at', 'is', null)
    .where('app.invite.expires_at', '>', new Date())
    .orderBy('app.invite.created_at', 'desc')
    .execute()
}

export default listWorkspaceInvites
