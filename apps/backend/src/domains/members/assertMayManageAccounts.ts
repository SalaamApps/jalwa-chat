import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'

type AssertMayManageAccounts = {
  organisationId: string
  userId: string
}

// An admin of any workspace of the organisation the person is in may manage their account
const assertMayManageAccounts = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, userId }: AssertMayManageAccounts,
) => {
  const workspaces = await trx
    .selectFrom('sync.workspace_member')
    .select('workspace_id')
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    .execute()
  const mayManage = workspaces.some((workspace) =>
    can(actor, 'member.manage_accounts', { type: 'workspace', organisationId, workspaceId: workspace.workspace_id }),
  )
  if (!mayManage) throw new ForbiddenError()
}

export default assertMayManageAccounts
