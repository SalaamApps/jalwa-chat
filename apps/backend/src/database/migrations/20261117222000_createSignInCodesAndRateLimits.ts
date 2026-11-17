import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .createTable('app.sign_in_code')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('email', 'text', (column) => column.notNull())
    .addColumn('code_hash', 'text', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('expires_at', 'timestamptz', (column) => column.notNull())
    .addColumn('used_at', 'timestamptz')
    .execute()

  await db.schema.createIndex('sign_in_code_email').on('app.sign_in_code').columns(['email', 'created_at']).execute()

  // Unlogged, so counting requests adds nothing to the WAL. A crash empties it, which only resets the counts.
  await db.schema
    .createTable('app.rate_limit')
    .modifyFront(sql`unlogged`)
    .addColumn('key', 'text', (column) => column.notNull())
    .addColumn('window_started_at', 'timestamptz', (column) => column.notNull())
    .addColumn('count', 'integer', (column) => column.notNull())
    .addPrimaryKeyConstraint('rate_limit_pkey', ['key', 'window_started_at'])
    .execute()

  await db.schema.createIndex('rate_limit_window_started_at').on('app.rate_limit').column('window_started_at').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.rate_limit').execute()
  await db.schema.dropTable('app.sign_in_code').execute()
}
