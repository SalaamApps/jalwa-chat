import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // A CSV of people being brought into a workspace, done row by row by a job. The results hold each managed account's
  // sign-in slip until the admin who ran it reads them once.
  await db.schema
    .createTable('app.member_import')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('created_by_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('rows', 'jsonb', (column) => column.notNull())
    .addColumn('results', 'jsonb', (column) => column.notNull().defaultTo(sql`'[]'::jsonb`))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('finished_at', 'timestamptz')
    .addColumn('slips_read_at', 'timestamptz')
    .execute()

  await db.schema.createIndex('member_import_workspace_id').on('app.member_import').column('workspace_id').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.member_import').execute()
}
