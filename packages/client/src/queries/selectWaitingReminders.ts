import type { Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// The times of the person's reminders not yet done, for the Reminders tab's badge, which counts those due
const selectWaitingReminders = (db: Kysely<Database>) =>
  db
    .selectFrom('saved_message')
    .select(['id', 'remind_at'])
    .where('remind_at', 'is not', null)
    .where('completed_at', 'is', null)
    .$narrowType<{ remind_at: NotNull }>()

export default selectWaitingReminders
