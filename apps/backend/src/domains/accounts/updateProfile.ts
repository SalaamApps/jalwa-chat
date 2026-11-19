import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import ManagedAccountError from '../../errors/ManagedAccountError.ts'
import writeProfile, { type UpdateProfilePayload } from './writeProfile.ts'

/**
 * Changes the name, preferred name or title the signed-in person goes by. Refused for a managed account, whose admins
 * change it with updateManagedProfile.
 */
const updateProfile = async (trx: Transaction<Database>, userId: string, changes: UpdateProfilePayload) => {
  const managed = await trx
    .selectFrom('sync.organisation_member')
    .select('id')
    .where('user_id', '=', userId)
    .where('managed', '=', true)
    .executeTakeFirst()
  if (managed) throw new ManagedAccountError('Your organisation manages this account, so it sets your name.')

  await writeProfile(trx, userId, changes)
}

export default updateProfile
