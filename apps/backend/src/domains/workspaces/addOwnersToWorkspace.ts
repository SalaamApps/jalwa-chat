import { getOrganisationRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import { BuiltInRole, WorkspaceRole } from '@jalwa/shared/roles'
import { RoomAudience, RoomMemberSource } from '@jalwa/shared/rooms'
import { sql, type Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import builtInRoleId from '../roles/builtInRoleId.ts'
import grantRoomAccess from '../rooms/grantRoomAccess.ts'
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
          role_id: builtInRoleId(organisationId, BuiltInRole.admin),
          via_ownership: true,
          default_grouping: sql<string>`(SELECT default_grouping FROM app.workspace WHERE id = ${workspaceId})`,
          support_enabled: sql<boolean>`(SELECT support_enabled FROM app.workspace WHERE id = ${workspaceId})`,
        })),
      )
      .onConflict((conflict) =>
        conflict.columns(['workspace_id', 'user_id']).doUpdateSet({
          role: WorkspaceRole.admin,
          role_id: builtInRoleId(organisationId, BuiltInRole.admin),
          via_ownership: true,
          expires_at: null,
          updated_at: new Date(),
        }),
      )
      .execute()
  }

  const ownerUserIds = owners.map((owner) => owner.user_id)
  await refreshWorkspaceAccess(trx, { workspaceId, userIds: ownerUserIds })

  // An owner is in the workspace like anyone, so they are in its rooms for the whole workspace
  const workspaceRooms = await trx
    .selectFrom('app.room')
    .select('id')
    .where('workspace_id', '=', workspaceId)
    .where('audience', '=', RoomAudience.workspace)
    .where('deleted_at', 'is', null)
    .orderBy('id')
    .execute()

  for (const room of workspaceRooms) {
    await grantRoomAccess(trx, {
      roomId: room.id,
      userIds: ownerUserIds,
      source: RoomMemberSource.workspace,
      grantedByUserId: null,
    })
  }
}

export default addOwnersToWorkspace
