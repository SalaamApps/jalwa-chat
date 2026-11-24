import type { Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// The accounts the person looks after in a workspace, such as their children's, whom they act for on tasks
const selectLinkedAccounts = (db: Kysely<Database>, { userId, workspaceId }: { userId: string; workspaceId: string }) =>
  db
    .selectFrom('workspace_member')
    .select(['user_id', 'workspace_id'])
    .where('linked_to_user_id', '=', userId)
    .where('workspace_id', '=', workspaceId)
    .$narrowType<{ user_id: NotNull }>()

export default selectLinkedAccounts
