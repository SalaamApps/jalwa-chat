import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

// Brings a person's own profile row in step with their account, or removes it once the account is deleted
const projectUserProfile = async (trx: Transaction<Database>, userId: string) => {
  const user = await trx
    .selectFrom('app.user')
    .select(['name', 'preferred_name', 'title', 'email', 'deleted_at'])
    .where('id', '=', userId)
    .executeTakeFirst()

  if (!user || user.deleted_at) {
    await trx.deleteFrom('sync.user_profile').where('id', '=', userId).execute()
    return
  }

  const values = { name: user.name, preferred_name: user.preferred_name, title: user.title, email: user.email }
  await trx
    .insertInto('sync.user_profile')
    .values({ id: userId, user_id: userId, ...values })
    .onConflict((conflict) => conflict.column('id').doUpdateSet(values))
    .execute()
}

export default projectUserProfile
