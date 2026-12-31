import type { InferResult, Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// A workspace's admins, by name, whom anyone can mention in their support conversation
const selectWorkspaceAdmins = (db: Kysely<Database>, { workspaceId }: { workspaceId: string }) =>
  db
    .selectFrom('workspace_admin')
    .select(['user_id', 'workspace_id', 'name'])
    .where('workspace_id', '=', workspaceId)
    .orderBy('name')
    .$narrowType<{ user_id: NotNull; workspace_id: NotNull }>()

export type WorkspaceAdminRow = InferResult<ReturnType<typeof selectWorkspaceAdmins>>[number]

export default selectWorkspaceAdmins
