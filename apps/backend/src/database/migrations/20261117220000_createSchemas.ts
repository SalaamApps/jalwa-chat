import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  await sql`CREATE SCHEMA IF NOT EXISTS app`.execute(db)
  await sql`CREATE SCHEMA IF NOT EXISTS sync`.execute(db)
}

export const down = async (db: Kysely<unknown>) => {
  // `app` stays, since it holds Kysely's own migration table
  await sql`DROP SCHEMA sync CASCADE`.execute(db)
}
