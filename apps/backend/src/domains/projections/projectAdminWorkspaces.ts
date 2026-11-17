import { getWorkspaceRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import { MemberStatus } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

/**
 * Recomputes the admin_workspace rows of one workspace: one for each active member whose role reads every room. A
 * guest whose end date has passed gets none.
 * Writes only the difference, so calling it twice changes nothing the second time.
 */
const projectAdminWorkspaces = async (trx: Transaction<Database>, { workspaceId }: { workspaceId: string }) => {
  const admins = await trx
    .selectFrom('sync.workspace_member')
    .innerJoin('sync.organisation_member', (join) =>
      join
        .onRef('sync.organisation_member.organisation_id', '=', 'sync.workspace_member.organisation_id')
        .onRef('sync.organisation_member.user_id', '=', 'sync.workspace_member.user_id'),
    )
    .select(['sync.workspace_member.user_id', 'sync.workspace_member.organisation_id'])
    .where('sync.workspace_member.workspace_id', '=', workspaceId)
    .where('sync.workspace_member.role', 'in', getWorkspaceRolesAllowing('room.read_all'))
    .where('sync.organisation_member.status', '=', MemberStatus.active)
    .where((eb) =>
      eb.or([
        eb('sync.workspace_member.expires_at', 'is', null),
        eb('sync.workspace_member.expires_at', '>', new Date()),
      ]),
    )
    .execute()

  const existing = await trx
    .selectFrom('sync.admin_workspace')
    .select(['id', 'user_id'])
    .where('workspace_id', '=', workspaceId)
    .execute()

  const adminUserIds = new Set(admins.map((admin) => admin.user_id))
  const existingUserIds = new Set(existing.map((row) => row.user_id))

  const staleIds = existing.filter((row) => !adminUserIds.has(row.user_id)).map((row) => row.id)
  const missing = admins.filter((admin) => !existingUserIds.has(admin.user_id))

  if (staleIds.length > 0) await trx.deleteFrom('sync.admin_workspace').where('id', 'in', staleIds).execute()

  if (missing.length > 0) {
    await trx
      .insertInto('sync.admin_workspace')
      .values(
        missing.map((admin) => ({
          user_id: admin.user_id,
          workspace_id: workspaceId,
          organisation_id: admin.organisation_id,
        })),
      )
      // Another transaction projecting the same workspace may have added the row since it was read
      .onConflict((conflict) => conflict.columns(['user_id', 'workspace_id']).doNothing())
      .execute()
  }
}

export default projectAdminWorkspaces
