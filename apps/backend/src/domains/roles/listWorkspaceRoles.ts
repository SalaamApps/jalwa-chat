import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import { BuiltInRole } from '@jalwa/shared/roles'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'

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

  return (
    db
      .selectFrom('app.role')
      .select(['id', 'name', 'built_in', 'actions', 'reach'])
      .where('organisation_id', '=', workspace.organisation_id)
      .where('deleted_at', 'is', null)
      // Admin, manager, standard user, then the organisation's own by name
      .orderBy((eb) =>
        eb
          .case()
          .when('built_in', '=', BuiltInRole.admin)
          .then(0)
          .when('built_in', '=', BuiltInRole.manager)
          .then(1)
          .when('built_in', '=', BuiltInRole.member)
          .then(2)
          .else(3)
          .end(),
      )
      .orderBy('name')
      .execute()
  )
}

export default listWorkspaceRoles
