import { type Kysely, sql } from 'kysely'

/**
 * Over-the-air updates of the app. A publish adds a row, and the newest row for a channel, platform and runtime
 * version is what phones get: an update, or a rollback to the code their build came with. Each row's body is kept
 * exactly as it was signed, since the app checks the signature against those bytes.
 */
export const up = async (db: Kysely<unknown>) => {
  await sql`CREATE TYPE app.app_update_kind AS ENUM ('update', 'rollback')`.execute(db)

  await db.schema
    .createTable('app.app_update')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('channel', 'text', (column) => column.notNull())
    .addColumn('platform', sql`app.device_platform`, (column) => column.notNull())
    .addColumn('runtime_version', 'text', (column) => column.notNull())
    .addColumn('kind', sql`app.app_update_kind`, (column) => column.notNull())
    .addColumn('body', 'text', (column) => column.notNull())
    .addColumn('signature', 'text', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()
  await db.schema
    .createIndex('app_update_latest')
    .on('app.app_update')
    .columns(['channel', 'platform', 'runtime_version', 'created_at desc'])
    .execute()

  // Each runtime version a publisher has said a build has, so an update for one nobody has is refused rather than
  // reaching no phone. Only publishing writes here; phones asking for updates never do
  await db.schema
    .createTable('app.app_update_runtime')
    .addColumn('channel', 'text', (column) => column.notNull())
    .addColumn('platform', sql`app.device_platform`, (column) => column.notNull())
    .addColumn('runtime_version', 'text', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint('app_update_runtime_pkey', ['channel', 'platform', 'runtime_version'])
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.app_update_runtime').execute()
  await db.schema.dropTable('app.app_update').execute()
  await sql`DROP TYPE app.app_update_kind`.execute(db)
}
