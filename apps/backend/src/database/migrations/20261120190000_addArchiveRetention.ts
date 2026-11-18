import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // How long the archive keeps what edited, deleted and removed messages said, and their files
  await db.schema
    .alterTable('app.organisation')
    .addColumn('archive_retention_days', 'integer', (column) =>
      column
        .notNull()
        .defaultTo(365)
        .check(sql`archive_retention_days BETWEEN 30 AND 3650`),
    )
    .execute()

  await db.schema.createIndex('message_revision_created_at').on('app.message_revision').column('created_at').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropIndex('app.message_revision_created_at').execute()
  await db.schema.alterTable('app.organisation').dropColumn('archive_retention_days').execute()
}
