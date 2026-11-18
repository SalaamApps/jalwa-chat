import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  await sql`CREATE TYPE app.device_platform AS ENUM ('ios', 'android')`.execute(db)

  // One per install of the app, with the id the device made. Its push token is here too, one per install. A device
  // of a revoked session gets no pushes and is cleaned up.
  await db.schema
    .createTable('app.device')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('session_id', 'uuid', (column) => column.notNull().references('app.session.id'))
    .addColumn('platform', sql`app.device_platform`, (column) => column.notNull())
    .addColumn('app_version', 'text', (column) => column.notNull())
    // Quiet hours are kept in it
    .addColumn('time_zone', 'text', (column) => column.notNull())
    .addColumn('notifications_allowed', 'boolean', (column) => column.notNull())
    .addColumn('push_token', 'text', (column) => column.unique())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('last_seen_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('device_user_id').on('app.device').column('user_id').execute()
  await db.schema.createIndex('device_session_id').on('app.device').column('session_id').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.device').execute()
  await sql`DROP TYPE app.device_platform`.execute(db)
}
