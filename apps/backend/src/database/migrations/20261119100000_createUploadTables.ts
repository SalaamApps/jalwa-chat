import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // A write the backend refused, synced to its author with what their device sent, so a refused message shows as
  // "Not sent" with Copy and Try again rather than vanishing. Removed when dismissed, or after 30 days.
  await db.schema
    .createTable('sync.write_rejection')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('client_id', 'text', (column) => column.notNull())
    .addColumn('transaction_id', 'bigint')
    .addColumn('table_name', 'text', (column) => column.notNull())
    .addColumn('row_id', 'text', (column) => column.notNull())
    .addColumn('operation', 'text', (column) => column.notNull())
    .addColumn('reason_code', 'text', (column) => column.notNull())
    .addColumn('reason', 'text', (column) => column.notNull())
    .addColumn('content', 'jsonb')
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('write_rejection_user_id').on('sync.write_rejection').column('user_id').execute()
  await db.schema.createIndex('write_rejection_created_at').on('sync.write_rejection').column('created_at').execute()

  // Unexpected failures of each local transaction, so one that keeps failing is parked instead of blocking the device
  await db.schema
    .createTable('app.upload_failure')
    .addColumn('client_id', 'text', (column) => column.notNull())
    .addColumn('transaction_id', 'bigint', (column) => column.notNull())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('attempts', 'integer', (column) => column.notNull())
    .addColumn('first_failed_at', 'timestamptz', (column) => column.notNull())
    .addColumn('last_failed_at', 'timestamptz', (column) => column.notNull())
    .addColumn('last_error', 'text', (column) => column.notNull())
    .addPrimaryKeyConstraint('upload_failure_pkey', ['client_id', 'transaction_id'])
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.upload_failure').execute()
  await db.schema.dropTable('sync.write_rejection').execute()
}
