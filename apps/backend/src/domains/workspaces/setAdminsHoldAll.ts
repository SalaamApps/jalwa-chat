import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'
import projectAdminWorkspaces from '../projections/projectAdminWorkspaces.ts'
import projectRoomReaders from '../projections/projectRoomReaders.ts'
import projectRoomSummary from '../projections/projectRoomSummary.ts'
import projectTaskAccess from '../projections/projectTaskAccess.ts'

/**
 * Sets whether admins' devices hold every room of a workspace. Turned off, the workspace's bucket stops, and its
 * admins get reader rows for the rooms they joined, the rooms they open, and a summary of every room for the room
 * list. Turned on again, the summaries and opened rooms go. Neither changes the sync config, so no device downloads
 * everything again. Owners decide, from what devices report about their first sync and database size.
 */
const setAdminsHoldAll = async (
  trx: Transaction<Database>,
  actor: Actor,
  { workspaceId, holdAll }: { workspaceId: string; holdAll: boolean },
) => {
  const workspace = await trx
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .forUpdate()
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  assertCan(actor, 'organisation.edit', { type: 'organisation', organisationId: workspace.organisation_id })

  await trx.updateTable('app.workspace').set({ admins_hold_all: holdAll }).where('id', '=', workspaceId).execute()
  await projectAdminWorkspaces(trx, { workspaceId })

  const admins = await trx
    .selectFrom('sync.admin_workspace')
    .select('user_id')
    .where('workspace_id', '=', workspaceId)
    .execute()
  const userIds = admins.map((admin) => admin.user_id)
  const rooms = await trx
    .selectFrom('app.room')
    .select('id')
    .where('workspace_id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .execute()

  if (holdAll) {
    await trx.deleteFrom('sync.room_summary').where('workspace_id', '=', workspaceId).execute()
    if (rooms.length > 0) {
      await trx
        .deleteFrom('app.room_opened')
        .where(
          'room_id',
          'in',
          rooms.map((room) => room.id),
        )
        .execute()
    }
  } else {
    for (const room of rooms) await projectRoomSummary(trx, room.id)
  }

  await projectRoomReaders(trx, { workspaceId, userIds })
  await projectTaskAccess(trx, { workspaceId, userIds })

  await recordAuditEvent(trx, {
    organisationId: workspace.organisation_id,
    workspaceId,
    actorUserId: actor.userId,
    action: 'workspace.set_admins_hold_all',
    subjectType: 'workspace',
    subjectId: workspaceId,
    details: { holdAll },
  })
}

export default setAdminsHoldAll
