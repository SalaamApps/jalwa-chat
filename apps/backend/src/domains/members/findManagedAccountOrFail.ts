import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'

type FindManagedAccountOrFail = {
  organisationId: string
  userId: string
}

// Finds a managed account of the organisation that the actor may manage: an admin of any workspace it is in may
const findManagedAccountOrFail = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, userId }: FindManagedAccountOrFail,
) => {
  const account = await trx
    .selectFrom('sync.organisation_member')
    .innerJoin('app.organisation', 'app.organisation.id', 'sync.organisation_member.organisation_id')
    .select(['sync.organisation_member.username', 'app.organisation.handle'])
    .where('sync.organisation_member.organisation_id', '=', organisationId)
    .where('sync.organisation_member.user_id', '=', userId)
    .where('sync.organisation_member.managed', '=', true)
    .executeTakeFirst()
  if (!account?.username) throw new NotFoundError('account')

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

  return { username: account.username, handle: account.handle }
}

export default findManagedAccountOrFail
