import type { Actor } from '@jalwa/shared/permissions/Actor'
import mayGiveRole from '@jalwa/shared/permissions/mayGiveRole'
import { BuiltInRole, type WorkspaceRole } from '@jalwa/shared/roles'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'

type FindGivableRole = {
  organisationId: string
  workspaceId: string
  // The role by id, or by the built-in an app from before roles were given names
  roleId?: string
  role?: WorkspaceRole
}

/**
 * One of the organisation's roles that the actor may give in the workspace, as their own role holds everything it
 * allows. A standard user's when neither is given.
 */
const findGivableRole = async (
  db: DatabaseExecutor,
  actor: Actor,
  { organisationId, workspaceId, roleId, role }: FindGivableRole,
) => {
  const found = await db
    .selectFrom('app.role')
    .select(['id', 'name', 'actions', 'reach'])
    .where('organisation_id', '=', organisationId)
    .where('deleted_at', 'is', null)
    .$if(roleId !== undefined, (query) => query.where('id', '=', roleId ?? ''))
    .$if(roleId === undefined, (query) => query.where('built_in', '=', role ? BuiltInRole[role] : BuiltInRole.member))
    // Held, so it isn't deleted while it is given
    .forShare()
    .executeTakeFirst()
  if (!found) throw new NotFoundError('role')
  if (!mayGiveRole(actor, workspaceId, found)) throw new ForbiddenError()
  return found
}

export default findGivableRole
