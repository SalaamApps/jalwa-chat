import type { Kysely, Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import projectUserProfile from '../accounts/projectUserProfile.ts'
import projectAdminPersonLabels from '../labels/projectAdminPersonLabels.ts'
import projectMemberLabelIds from '../labels/projectMemberLabelIds.ts'
import projectPendingInvites from '../members/projectPendingInvites.ts'
import projectRoomSummary from '../projections/projectRoomSummary.ts'
import projectWorkspaceRoles from '../projections/projectWorkspaceRoles.ts'
import lockRoom from '../rooms/lockRoom.ts'
import reconcileRoomMembers from '../rooms/reconcileRoomMembers.ts'
import projectSupportConversation from '../support/projectSupportConversation.ts'
import refreshWorkspaceAccess from '../workspaces/refreshWorkspaceAccess.ts'
import CountSyncWrites from './CountSyncWrites.ts'

// A pause between transactions, so replication to PowerSync keeps up with a repair of a large organisation
const PAUSE_MS = 20

/**
 * Rebuilds every projected row of one organisation with the same code the actions run, and answers how many rows it
 * had to change. Projections write only differences, so anything above zero is drift that a fix should explain. Each
 * room is its own transaction, then each workspace, then the organisation's people, with a short pause between, so
 * nothing holds the organisation and PowerSync keeps up. It is also how data brought in from elsewhere is projected:
 * an import writes the app rows and runs this.
 */
const repairOrganisation = async (db: Kysely<Database>, organisationId: string) => {
  let changed = 0
  const step = async (work: (trx: Transaction<Database>) => Promise<void>) => {
    const counter = new CountSyncWrites()
    await db.transaction().execute((trx) => work(trx.withPlugin(counter)))
    changed += counter.count
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
  }

  const workspaces = await db
    .selectFrom('app.workspace')
    .select('id')
    .where('organisation_id', '=', organisationId)
    .where('deleted_at', 'is', null)
    .orderBy('id')
    .execute()

  // Rooms decide who runs them from the role on each membership, so roles come first
  await step((trx) => projectWorkspaceRoles(trx, { organisationId }))

  for (const workspace of workspaces) {
    const rooms = await db
      .selectFrom('app.room')
      .select('id')
      .where('workspace_id', '=', workspace.id)
      .where('deleted_at', 'is', null)
      .orderBy('id')
      .execute()
    for (const { id: roomId } of rooms) {
      await step(async (trx) => {
        const room = await lockRoom(trx, roomId)
        await reconcileRoomMembers(trx, room)
        await projectSupportConversation(trx, room)
        await projectRoomSummary(trx, roomId)
      })
    }

    await step(async (trx) => {
      const members = await trx
        .selectFrom('sync.workspace_member')
        .select('user_id')
        .where('workspace_id', '=', workspace.id)
        .execute()
      await refreshWorkspaceAccess(trx, { workspaceId: workspace.id, userIds: members.map((row) => row.user_id) })
    })
  }

  const people = await db
    .selectFrom('sync.organisation_member')
    .innerJoin('app.user', 'app.user.id', 'sync.organisation_member.user_id')
    .select(['app.user.id', 'app.user.email'])
    .where('sync.organisation_member.organisation_id', '=', organisationId)
    .execute()
  await step(async (trx) => {
    const userIds = people.map((person) => person.id)
    await projectMemberLabelIds(trx, { organisationId, userIds })
    await projectAdminPersonLabels(trx, { organisationId, userIds })
    for (const person of people) {
      await projectUserProfile(trx, person.id)
      if (person.email) await projectPendingInvites(trx, person.email)
    }
  })

  return changed
}

export default repairOrganisation
