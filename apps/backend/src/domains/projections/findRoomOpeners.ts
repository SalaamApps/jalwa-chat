import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import type { ProjectionScope } from './ProjectionScope.ts'

/**
 * The admins who opened these rooms without joining them, in workspaces that limit what admins hold, and still run
 * the workspace. Their opening gives them the room's reader and task reply rows.
 */
const findRoomOpeners = (trx: Transaction<Database>, scope: ProjectionScope) =>
  trx
    .selectFrom('app.room_opened')
    .innerJoin('app.room', 'app.room.id', 'app.room_opened.room_id')
    .innerJoin('sync.admin_workspace', (join) =>
      join
        .onRef('sync.admin_workspace.workspace_id', '=', 'app.room.workspace_id')
        .onRef('sync.admin_workspace.user_id', '=', 'app.room_opened.user_id'),
    )
    .select(['app.room_opened.room_id', 'app.room_opened.user_id', 'app.room.workspace_id'])
    .$if('roomId' in scope, (query) =>
      query.where('app.room_opened.room_id', '=', 'roomId' in scope ? scope.roomId : ''),
    )
    .$if('workspaceId' in scope, (query) =>
      query.where('app.room.workspace_id', '=', 'workspaceId' in scope ? scope.workspaceId : ''),
    )
    .$if(Boolean(scope.userIds), (query) => query.where('app.room_opened.user_id', 'in', scope.userIds ?? []))
    .where('app.room.deleted_at', 'is', null)
    .where('sync.admin_workspace.holds_all', '=', false)
    .execute()

export default findRoomOpeners
