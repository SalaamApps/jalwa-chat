import { MemberStatus } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import membershipAllows from '../../permissions/membershipAllows.ts'

/**
 * Recomputes the admin_workspace rows of one workspace: one for each active member whose role reads every room. A
 * guest whose end date has passed gets none. Each says whether their devices hold every room, from the workspace's
 * setting, and the name they go by. Someone who is no longer an admin loses their choice of support pushes.
 * Writes only the difference, so calling it twice changes nothing the second time.
 */
const projectAdminWorkspaces = async (trx: Transaction<Database>, { workspaceId }: { workspaceId: string }) => {
  const workspace = await trx
    .selectFrom('app.workspace')
    .select('admins_hold_all')
    .where('id', '=', workspaceId)
    .executeTakeFirstOrThrow()
  const holdsAll = workspace.admins_hold_all

  const admins = await trx
    .selectFrom('sync.workspace_member')
    .innerJoin('sync.organisation_member', (join) =>
      join
        .onRef('sync.organisation_member.organisation_id', '=', 'sync.workspace_member.organisation_id')
        .onRef('sync.organisation_member.user_id', '=', 'sync.workspace_member.user_id'),
    )
    .innerJoin('app.user', 'app.user.id', 'sync.workspace_member.user_id')
    .select((eb) => [
      'sync.workspace_member.user_id',
      'sync.workspace_member.organisation_id',
      eb.fn.coalesce('app.user.preferred_name', 'app.user.name').as('name'),
    ])
    .where('sync.workspace_member.workspace_id', '=', workspaceId)
    .where(membershipAllows('sync.workspace_member.role_actions', 'room.read_all'))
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
    .select(['id', 'user_id', 'holds_all', 'name'])
    .where('workspace_id', '=', workspaceId)
    .execute()

  const adminUserIds = new Set(admins.map((admin) => admin.user_id))
  const existingUserIds = new Set(existing.map((row) => row.user_id))

  const stale = existing.filter((row) => !adminUserIds.has(row.user_id))
  const missing = admins.filter((admin) => !existingUserIds.has(admin.user_id))

  if (stale.length > 0) {
    await trx
      .deleteFrom('sync.admin_workspace')
      .where(
        'id',
        'in',
        stale.map((row) => row.id),
      )
      .execute()
    // Someone who is an admin again starts with support pushes on, as a new admin does
    await trx
      .deleteFrom('app.support_push_off')
      .where('workspace_id', '=', workspaceId)
      .where(
        'user_id',
        'in',
        stale.map((row) => row.user_id),
      )
      .execute()
  }

  const changedIds = existing
    .filter((row) => adminUserIds.has(row.user_id) && row.holds_all !== holdsAll)
    .map((row) => row.id)
  if (changedIds.length > 0) {
    await trx.updateTable('sync.admin_workspace').set({ holds_all: holdsAll }).where('id', 'in', changedIds).execute()
  }

  // writeProfile keeps names as people rename themselves, so this rarely changes more than a row
  const nameByUserId = new Map(admins.map((admin) => [admin.user_id, admin.name]))
  for (const row of existing) {
    const name = nameByUserId.get(row.user_id)
    if (name === undefined || name === row.name) continue
    await trx.updateTable('sync.admin_workspace').set({ name }).where('id', '=', row.id).execute()
  }

  if (missing.length > 0) {
    await trx
      .insertInto('sync.admin_workspace')
      .values(
        missing.map((admin) => ({
          user_id: admin.user_id,
          workspace_id: workspaceId,
          organisation_id: admin.organisation_id,
          holds_all: holdsAll,
          name: admin.name,
        })),
      )
      // Another transaction projecting the same workspace may have added the row since it was read
      .onConflict((conflict) => conflict.columns(['user_id', 'workspace_id']).doNothing())
      .execute()

    // Nobody hides an admin, so people who hid someone before they became one see them again
    await trx
      .deleteFrom('sync.hidden_person')
      .where(
        'hidden_user_id',
        'in',
        missing.map((admin) => admin.user_id),
      )
      .where('user_id', 'in', (eb) =>
        eb.selectFrom('sync.workspace_member').select('user_id').where('workspace_id', '=', workspaceId),
      )
      .execute()
  }
}

export default projectAdminWorkspaces
