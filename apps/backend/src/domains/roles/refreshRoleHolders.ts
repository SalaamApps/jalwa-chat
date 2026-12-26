import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import leavePostedRooms from '../members/leavePostedRooms.ts'
import projectWorkspaceRoles from '../projections/projectWorkspaceRoles.ts'
import refreshWorkspaceAccess from '../workspaces/refreshWorkspaceAccess.ts'

const BATCH_SIZE = 200

/**
 * Brings everyone who has a role in step after its owners change what it allows or whom it reaches: what their
 * memberships allow, and so what they read and run. Someone whose role stopped reading every room leaves the rooms they
 * only wrote in as an admin, as when they are given another role. One batch of people of one workspace per
 * transaction, so a role on thousands of people never holds a long lock.
 */
const refreshRoleHolders = async (db: Kysely<Database>, roleId: string) => {
  const holders = await db
    .selectFrom('sync.workspace_member')
    .select(['workspace_id', 'user_id'])
    .where('role_id', '=', roleId)
    .orderBy('workspace_id')
    .orderBy('user_id')
    .execute()

  for (const [workspaceId, members] of Map.groupBy(holders, (holder) => holder.workspace_id)) {
    for (let start = 0; start < members.length; start += BATCH_SIZE) {
      const batch = members.slice(start, start + BATCH_SIZE)
      const userIds = batch.map((member) => member.user_id)
      await db.transaction().execute(async (trx) => {
        // Read and held in each batch, as the role may change again while this runs, and that change runs this again
        const role = await trx
          .selectFrom('app.role')
          .select(['organisation_id', 'actions'])
          .where('id', '=', roleId)
          .forShare()
          .executeTakeFirstOrThrow()
        // Before the rooms are reconciled, which read what the membership allows
        await projectWorkspaceRoles(trx, { organisationId: role.organisation_id, workspaceId, userIds })
        // Owners run every workspace whatever their role says, so they keep their rooms
        if (!role.actions.includes('room.read_all')) {
          // Only those who still have it, as someone may have been given another role since
          const stillHolding = await trx
            .selectFrom('sync.workspace_member')
            .select('user_id')
            .where('workspace_id', '=', workspaceId)
            .where('user_id', 'in', userIds)
            .where('role_id', '=', roleId)
            .where('via_ownership', '=', false)
            .execute()
          await leavePostedRooms(trx, { workspaceId, userIds: stillHolding.map((member) => member.user_id) })
        }
        await refreshWorkspaceAccess(trx, { workspaceId, userIds })
      })
    }
  }
}

export default refreshRoleHolders
