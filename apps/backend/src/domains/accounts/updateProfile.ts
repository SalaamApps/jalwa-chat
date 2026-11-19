import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import ManagedAccountError from '../../errors/ManagedAccountError.ts'
import reconcileRoomsOf from '../members/reconcileRoomsOf.ts'
import projectUserProfile from './projectUserProfile.ts'

export type UpdateProfilePayload = {
  name?: string
  preferredName?: string | null
  title?: string | null
}

/**
 * Changes the name, preferred name or title a person goes by. Their own profile row changes, and so do their member
 * rows in every room, which carry the name others see. Forwarded copies keep the name they were sent with. Refused for a
 * managed account, whose name its organisation sets.
 */
const updateProfile = async (
  trx: Transaction<Database>,
  userId: string,
  { name, preferredName, title }: UpdateProfilePayload,
) => {
  const managed = await trx
    .selectFrom('sync.organisation_member')
    .select('id')
    .where('user_id', '=', userId)
    .where('managed', '=', true)
    .executeTakeFirst()
  if (managed) throw new ManagedAccountError('Your organisation manages this account, so it sets your name.')

  await trx
    .updateTable('app.user')
    .set({ name, preferred_name: preferredName, title, updated_at: new Date() })
    .where('id', '=', userId)
    .where('deleted_at', 'is', null)
    .executeTakeFirstOrThrow()

  await projectUserProfile(trx, userId)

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

export default updateProfile
