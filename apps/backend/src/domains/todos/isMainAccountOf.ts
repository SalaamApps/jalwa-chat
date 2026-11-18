import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

// Whether a person is the main account of another in a workspace, and so acts for them on their tasks
const isMainAccountOf = async (
  trx: Transaction<Database>,
  userId: string,
  { linkedUserId, workspaceId }: { linkedUserId: string; workspaceId: string },
): Promise<boolean> =>
  Boolean(
    await trx
      .selectFrom('sync.workspace_member')
      .select('id')
      .where('workspace_id', '=', workspaceId)
      .where('user_id', '=', linkedUserId)
      .where('linked_to_user_id', '=', userId)
      .executeTakeFirst(),
  )

export default isMainAccountOf
