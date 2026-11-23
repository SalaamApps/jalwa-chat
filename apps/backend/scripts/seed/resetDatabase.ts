import { type Kysely, sql } from 'kysely'

import type { Database } from '../../src/database/types.ts'

/**
 * Empties every table the app uses, keeping the migrations' own record, so seeding starts from nothing each time.
 */
const resetDatabase = async (db: Kysely<Database>) => {
  const { rows } = await sql<{ name: string }>`
    SELECT format('%I.%I', schemaname, tablename) AS name
    FROM pg_tables
    WHERE schemaname IN ('app', 'sync') AND tablename NOT LIKE 'kysely_%'
  `.execute(db)
  await sql.raw(`TRUNCATE ${rows.map((row) => row.name).join(', ')} RESTART IDENTITY CASCADE`).execute(db)
}

export default resetDatabase
