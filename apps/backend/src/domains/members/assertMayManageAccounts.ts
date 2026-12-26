import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import actionsOf from '@jalwa/shared/permissions/actionsOf'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'

type AssertMayManageAccounts = {
  organisationId: string
  userId: string
}

/**
 * An admin of any workspace of the organisation the person is in may manage their account. If the person runs a
 * workspace, only someone who may manage accounts in each one they run may, as a new password or email would let
 * an admin of one workspace sign in as an admin of another.
 */
const assertMayManageAccounts = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, userId }: AssertMayManageAccounts,
) => {
  const workspaces = await trx
    .selectFrom('sync.workspace_member')
    .select(['workspace_id', 'role_actions'])
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    // Held, so a change of role can't land between this check and what the caller does
    .orderBy('workspace_id')
    .forUpdate()
    .execute()
  const managesIn = (workspaceId: string) =>
    can(actor, 'member.manage_accounts', { type: 'workspace', organisationId, workspaceId })

  const mayManage = workspaces.some((workspace) => managesIn(workspace.workspace_id))
  const runsOtherWorkspace = workspaces.some(
    (workspace) => actionsOf(workspace.role_actions).has('room.read_all') && !managesIn(workspace.workspace_id),
  )
  if (!mayManage || runsOtherWorkspace) throw new ForbiddenError()
}

export default assertMayManageAccounts
