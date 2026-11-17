import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

type LockMembers = {
  organisationId: string
  workspaceId: string
  userIds: string[]
}

/**
 * Holds people's organisation and workspace memberships against change until the transaction ends. Granting access
 * takes this before the room's lock, and removing, suspending or changing a role updates those rows first. So the two
 * run one after the other, and the second sees what the first did.
 */
const lockMembers = async (trx: Transaction<Database>, { organisationId, workspaceId, userIds }: LockMembers) => {
  if (userIds.length === 0) return

  const sortedUserIds = [...new Set(userIds)].toSorted()

  await trx
    .selectFrom('sync.organisation_member')
    .select('id')
    .where('organisation_id', '=', organisationId)
    .where('user_id', 'in', sortedUserIds)
    .orderBy('user_id')
    .forShare()
    .execute()

  await trx
    .selectFrom('sync.workspace_member')
    .select('id')
    .where('workspace_id', '=', workspaceId)
    .where('user_id', 'in', sortedUserIds)
    .orderBy('user_id')
    .forShare()
    .execute()
}

export default lockMembers
