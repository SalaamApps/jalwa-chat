import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // For long work such as the daily repair, so it never holds up imports and auto-delete in the bulk lane
  await sql`ALTER TYPE app.job_lane ADD VALUE 'maintenance'`.execute(db)
}

// Postgres cannot take a value out of an enum, and an unused one does no harm
export const down = async () => {}
