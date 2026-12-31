import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import reconcileRoomsOf from '../members/reconcileRoomsOf.ts'
import projectUserProfile from './projectUserProfile.ts'

export type UpdateProfilePayload = {
  name?: string
  preferredName?: string | null
  title?: string | null
}

/**
 * Writes the name, preferred name or title a person goes by. Their own profile row changes, and so do their member rows
 * in every room and the workspaces they run, which carry the name others see. Forwarded copies keep the name they were sent with. Checks nothing,
 * so callers decide who may change it.
 */
const writeProfile = async (
  trx: Transaction<Database>,
  userId: string,
  { name, preferredName, title }: UpdateProfilePayload,
) => {
  await trx
    .updateTable('app.user')
    .set({ name, preferred_name: preferredName, title, updated_at: new Date() })
    .where('id', '=', userId)
    .where('deleted_at', 'is', null)
    .executeTakeFirstOrThrow()

  await projectUserProfile(trx, userId)
  // The name the workspaces they run mention them by in support conversations
  await trx
    .updateTable('sync.admin_workspace')
    .set((eb) => ({
      name: eb
        .selectFrom('app.user')
        .select((user) => user.fn.coalesce('preferred_name', 'name').as('name'))
        .where('id', '=', userId),
    }))
    .where('user_id', '=', userId)
    .execute()

  const workspaces = await trx
    .selectFrom('sync.workspace_member')
    .select('workspace_id')
    .where('user_id', '=', userId)
    // In a fixed order, so two of these at once lock rooms in the same order
    .orderBy('workspace_id')
    .execute()
  for (const { workspace_id } of workspaces) {
    await reconcileRoomsOf(trx, { workspaceId: workspace_id, userIds: [userId] })
  }
}

export default writeProfile
