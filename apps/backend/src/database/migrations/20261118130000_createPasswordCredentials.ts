import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // Kept apart from app.user, whose own row is projected to the person, so a password hash is never near a synced row
  await db.schema
    .createTable('app.password_credential')
    .addColumn('user_id', 'uuid', (column) => column.primaryKey().references('app.user.id'))
    .addColumn('password_hash', 'text', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.password_credential').execute()
}
