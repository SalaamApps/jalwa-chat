import type { Kysely } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // What the app reports with its heartbeat, so owners can see when admins' devices hold too much
  await db.schema
    .alterTable('app.device')
    .addColumn('first_sync_ms', 'integer')
    .addColumn('database_bytes', 'bigint')
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('app.device').dropColumn('first_sync_ms').dropColumn('database_bytes').execute()
}
