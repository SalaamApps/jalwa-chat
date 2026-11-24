import type { Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// The people the person hid
const selectHiddenPeople = (db: Kysely<Database>) =>
  db.selectFrom('hidden_person').select(['id', 'hidden_user_id']).$narrowType<{ hidden_user_id: NotNull }>()

export default selectHiddenPeople
