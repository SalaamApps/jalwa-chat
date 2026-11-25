import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

// Sets or moves a saved message's reminder, such as a snooze. A new time undoes done, as the backend does.
const setReminder = async (db: Kysely<Database>, savedId: string, remindAt: string | null) => {
  await db
    .updateTable('saved_message')
    .set({ remind_at: remindAt, completed_at: null })
    .where('id', '=', savedId)
    .execute()
}

export default setReminder
