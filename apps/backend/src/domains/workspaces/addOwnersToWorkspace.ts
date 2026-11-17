import { getOrganisationRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import { WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import refreshWorkspaceAccess from './refreshWorkspaceAccess.ts'

type AddOwnersToWorkspace = {
  workspaceId: string
  organisationId: string
  userIds?: string[]
}

/**
 * Makes owners admins of the workspace through rows flagged `via_ownership`. Streams find what to send from a
 * person's own rows, so an owner needs a real membership in every workspace. With no `userIds`, adds every owner.
 */
const addOwnersToWorkspace = async (
  trx: Transaction<Database>,
  { workspaceId, organisationId, userIds }: AddOwnersToWorkspace,
) => {
  let query = trx
    .selectFrom('sync.organisation_member')
    .select('user_id')
    .where('organisation_id', '=', organisationId)
    .where('role', 'in', getOrganisationRolesAllowing('organisation.manage_owners'))
  if (userIds) query = query.where('user_id', 'in', userIds)
  const owners = await query.execute()

  if (owners.length > 0) {
    await trx
      .insertInto('sync.workspace_member')
      .values(
        owners.map((owner) => ({
          workspace_id: workspaceId,
          organisation_id: organisationId,
          user_id: owner.user_id,
          role: WorkspaceRole.admin,
          via_ownership: true,
        })),
      )
      .onConflict((conflict) =>
        conflict
          .columns(['workspace_id', 'user_id'])
          .doUpdateSet({ role: WorkspaceRole.admin, via_ownership: true, expires_at: null, updated_at: new Date() }),
      )
      .execute()
  }

  await refreshWorkspaceAccess(trx, { workspaceId, userIds: owners.map((owner) => owner.user_id) })
}

export default addOwnersToWorkspace
