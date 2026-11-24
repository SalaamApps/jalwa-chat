import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

// What an admin's devices hold of a workspace: every room, or the rooms they joined
const selectAdminWorkspace = (db: Kysely<Database>, { userId, workspaceId }: { userId: string; workspaceId: string }) =>
  db
    .selectFrom('admin_workspace')
    .select(['workspace_id', 'holds_all'])
    .where('workspace_id', '=', workspaceId)
    .where('user_id', '=', userId)

export default selectAdminWorkspace
