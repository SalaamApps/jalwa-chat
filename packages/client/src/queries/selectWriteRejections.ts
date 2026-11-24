import type { Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// The person's writes the backend refused, the latest first, for them to see what did not go through
const selectWriteRejections = (db: Kysely<Database>) =>
  db
    .selectFrom('write_rejection')
    .selectAll()
    .orderBy('created_at', 'desc')
    .$narrowType<{ table_name: NotNull; operation: NotNull; reason: NotNull; created_at: NotNull }>()

export default selectWriteRejections
