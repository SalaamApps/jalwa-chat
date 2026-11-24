import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

// The person's own profile: the name, preferred name and title others see, and their email address
const selectUserProfile = (db: Kysely<Database>, { userId }: { userId: string }) =>
  db
    .selectFrom('user_profile')
    .select(['user_id', 'name', 'preferred_name', 'title', 'email'])
    .where('user_id', '=', userId)

export default selectUserProfile
