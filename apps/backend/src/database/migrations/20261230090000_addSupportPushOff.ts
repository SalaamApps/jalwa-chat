import { type Kysely, sql } from 'kysely'

// The admins of a workspace who get no pushes about its support conversations. Every other admin does
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .createTable('app.support_push_off')
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint('support_push_off_pkey', ['workspace_id', 'user_id'])
    .execute()
  // For deleting an account's rows
  await db.schema.createIndex('support_push_off_user_id').on('app.support_push_off').column('user_id').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.support_push_off').execute()
}
