import { type Kysely, sql } from 'kysely'

// When an account someone asked to delete is deleted, 30 days on, unless they sign in and keep it before then
export const up = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('app.user').addColumn('deletion_due_at', 'timestamptz').execute()
  await db.schema
    .createIndex('user_deletion_due_at_idx')
    .on('app.user')
    .column('deletion_due_at')
    .where(sql.ref('deletion_due_at'), 'is not', null)
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('app.user').dropColumn('deletion_due_at').execute()
}
