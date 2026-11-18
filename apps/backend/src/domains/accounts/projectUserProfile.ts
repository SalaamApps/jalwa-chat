import { sql, type Transaction } from 'kysely'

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
    // An unchanged profile is left alone, since every write is downloaded again
    .onConflict((conflict) =>
      conflict
        .column('id')
        .doUpdateSet(values)
        .where(
          sql<boolean>`(sync.user_profile.name, sync.user_profile.preferred_name, sync.user_profile.title, sync.user_profile.email)
            IS DISTINCT FROM (excluded.name, excluded.preferred_name, excluded.title, excluded.email)`,
        ),
    )
    .execute()
}

export default projectUserProfile
