import type { WorkspaceRole } from '@jalwa/shared/roles'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

// The person's membership of a workspace, with the settings the workspace keeps for them
const selectWorkspaceMember = (
  db: Kysely<Database>,
  { userId, workspaceId }: { userId: string; workspaceId: string },
) =>
  db
    .selectFrom('workspace_member')
    .selectAll()
    .where('workspace_id', '=', workspaceId)
    .where('user_id', '=', userId)
    .$narrowType<{ role: WorkspaceRole }>()

export default selectWorkspaceMember
