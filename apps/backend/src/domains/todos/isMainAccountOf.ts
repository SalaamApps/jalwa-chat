import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'

// Whether a person is the main account of another in a workspace, and so acts for them on their tasks
const isMainAccountOf = async (
  db: DatabaseExecutor,
  userId: string,
  { linkedUserId, workspaceId }: { linkedUserId: string; workspaceId: string },
): Promise<boolean> =>
  Boolean(
    await db
      .selectFrom('sync.workspace_member')
      .select('id')
      .where('workspace_id', '=', workspaceId)
      .where('user_id', '=', linkedUserId)
      .where('linked_to_user_id', '=', userId)
      .executeTakeFirst(),
  )

export default isMainAccountOf
