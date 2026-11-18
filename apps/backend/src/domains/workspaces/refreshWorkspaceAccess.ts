import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import projectAdminPersonLabels from '../labels/projectAdminPersonLabels.ts'
import projectAdminWorkspaces from '../projections/projectAdminWorkspaces.ts'
import projectRoomReaders from '../projections/projectRoomReaders.ts'
import projectTaskAccess from '../projections/projectTaskAccess.ts'
import projectThreadReaders from '../projections/projectThreadReaders.ts'
import projectUserRooms from '../projections/projectUserRooms.ts'
import projectTodoRecipients from '../todos/projectTodoRecipients.ts'

type RefreshWorkspaceAccess = {
  workspaceId: string
  userIds: string[]
}

/**
 * Brings what people can read in a workspace in step after they join or leave it, are suspended, or their workspace
 * role changes. Someone who starts running
 * the workspace gets every room on their list and loses their reader rows, since the workspace's bucket carries every
 * room. Someone who stops gets them back for the rooms they are in.
 */
const refreshWorkspaceAccess = async (trx: Transaction<Database>, { workspaceId, userIds }: RefreshWorkspaceAccess) => {
  if (userIds.length === 0) return

  await projectAdminWorkspaces(trx, { workspaceId })

  await trx
    .updateTable('sync.room_member')
    .set((eb) => ({
      runs_workspace: eb
        .exists(
          eb
            .selectFrom('sync.admin_workspace')
            .select('sync.admin_workspace.id')
            .whereRef('sync.admin_workspace.user_id', '=', 'sync.room_member.user_id')
            .whereRef('sync.admin_workspace.workspace_id', '=', 'sync.room_member.workspace_id'),
        )
        .$castTo<boolean>(),
    }))
    .where('workspace_id', '=', workspaceId)
    .where('user_id', 'in', userIds)
    .execute()

  await projectRoomReaders(trx, { workspaceId, userIds })
  await projectTaskAccess(trx, { workspaceId, userIds })
  await projectTodoRecipients(trx, { workspaceId, userIds })
  await projectThreadReaders(trx, { workspaceId, userIds })

  const workspace = await trx
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .executeTakeFirstOrThrow()
  await projectAdminPersonLabels(trx, { organisationId: workspace.organisation_id, userIds })
  await projectUserRooms(trx, { workspaceId, userIds })
}

export default refreshWorkspaceAccess
