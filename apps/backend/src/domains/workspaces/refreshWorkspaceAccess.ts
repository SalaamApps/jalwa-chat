import type { ExpressionBuilder, Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import projectAdminPersonLabels from '../labels/projectAdminPersonLabels.ts'
import projectAdminWorkspaces from '../projections/projectAdminWorkspaces.ts'
import projectMemberVisibility from '../projections/projectMemberVisibility.ts'
import projectWorkspaceRoles from '../projections/projectWorkspaceRoles.ts'
import projectRoomReaders from '../projections/projectRoomReaders.ts'
import projectTaskAccess from '../projections/projectTaskAccess.ts'
import projectThreadReaders from '../projections/projectThreadReaders.ts'
import projectUserRooms from '../projections/projectUserRooms.ts'
import projectPollRecipients from '../polls/projectPollRecipients.ts'
import projectTodoRecipients from '../todos/projectTodoRecipients.ts'

type RefreshWorkspaceAccess = {
  workspaceId: string
  userIds: string[]
}

/**
 * Brings what people can read in a workspace in step after they join or leave it, are suspended, or their workspace
 * role changes. Copies the role onto the membership first. Someone who starts running the workspace gets every room on
 * their list and loses their reader rows, since the workspace's bucket carries every room. Someone who stops gets them
 * back for the rooms they are in.
 */
const refreshWorkspaceAccess = async (trx: Transaction<Database>, { workspaceId, userIds }: RefreshWorkspaceAccess) => {
  if (userIds.length === 0) return

  const workspace = await trx
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .executeTakeFirstOrThrow()
  await projectWorkspaceRoles(trx, { organisationId: workspace.organisation_id, workspaceId, userIds })
  await projectAdminWorkspaces(trx, { workspaceId })

  // Only rows whose flag changes, since every write is downloaded again
  const runsWorkspace = (eb: ExpressionBuilder<Database, 'sync.room_member'>) =>
    eb.exists(
      eb
        .selectFrom('sync.admin_workspace')
        .select('sync.admin_workspace.id')
        .whereRef('sync.admin_workspace.user_id', '=', 'sync.room_member.user_id')
        .whereRef('sync.admin_workspace.workspace_id', '=', 'sync.room_member.workspace_id'),
    )
  await trx
    .updateTable('sync.room_member')
    .set((eb) => ({ runs_workspace: runsWorkspace(eb).$castTo<boolean>() }))
    .where('workspace_id', '=', workspaceId)
    .where('user_id', 'in', userIds)
    .where((eb) => eb('runs_workspace', 'is distinct from', runsWorkspace(eb).$castTo<boolean>()))
    .execute()

  await projectMemberVisibility(trx, { workspaceId, userIds })
  await projectRoomReaders(trx, { workspaceId, userIds })
  await projectTaskAccess(trx, { workspaceId, userIds })
  await projectTodoRecipients(trx, { workspaceId, userIds })
  await projectPollRecipients(trx, { workspaceId, userIds })
  await projectThreadReaders(trx, { workspaceId, userIds })

  await projectAdminPersonLabels(trx, { organisationId: workspace.organisation_id, userIds })
  await projectUserRooms(trx, { workspaceId, userIds })
}

export default refreshWorkspaceAccess
