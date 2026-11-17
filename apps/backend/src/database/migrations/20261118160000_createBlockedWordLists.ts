import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // Lives only on the backend, so no list is in the app and no device holds one
  await db.schema
    .createTable('app.blocked_word_list')
    .addColumn('organisation_id', 'uuid', (column) => column.primaryKey().references('app.organisation.id'))
    .addColumn('words', sql`text[]`, (column) => column.notNull().defaultTo(sql`'{}'`))
    .addColumn('updated_by_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.blocked_word_list').execute()
}
