import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import CannotRunWorkspaceError from '../../errors/CannotRunWorkspaceError.ts'

type AssertCanRunWorkspace = {
  organisationId: string
  userId: string
  // Leave out for every workspace of the organisation, as an owner runs them all
  workspaceId?: string
}

/**
 * Refuses to let a managed or linked account run a workspace. Whoever runs one reads every room, so a linked account
 * would read rooms without its main account. Holds the workspace memberships, so a link can't be made in between.
 */
const assertCanRunWorkspace = async (
  trx: Transaction<Database>,
  { organisationId, userId, workspaceId }: AssertCanRunWorkspace,
) => {
  const organisationMember = await trx
    .selectFrom('sync.organisation_member')
    .select('managed')
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    .executeTakeFirst()

  const memberships = await trx
    .selectFrom('sync.workspace_member')
    .select('linked_to_user_id')
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    .$if(workspaceId !== undefined, (query) => query.where('workspace_id', '=', workspaceId ?? ''))
    .orderBy('workspace_id')
    .forUpdate()
    .execute()

  if (organisationMember?.managed || memberships.some((membership) => membership.linked_to_user_id)) {
    throw new CannotRunWorkspaceError()
  }
}

export default assertCanRunWorkspace
