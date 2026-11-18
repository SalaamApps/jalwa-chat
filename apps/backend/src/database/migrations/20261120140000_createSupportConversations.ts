import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // Whose support conversation a support room is. One per person per workspace.
  await db.schema
    .alterTable('app.room')
    .addColumn('support_user_id', 'uuid', (column) => column.references('app.user.id'))
    .execute()
  await sql`
    CREATE UNIQUE INDEX room_support_user ON app.room (workspace_id, support_user_id) WHERE support_user_id IS NOT NULL
  `.execute(db)

  // One row per support conversation, for the admins' inbox
  await db.schema
    .createTable('sync.support_conversation')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('room_id', 'uuid', (column) => column.notNull().unique().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('last_message_at', 'timestamptz')
    .addColumn('waiting', 'boolean', (column) => column.notNull().defaultTo(false))
    .execute()

  await db.schema
    .createIndex('support_conversation_workspace_id')
    .on('sync.support_conversation')
    .column('workspace_id')
    .execute()

  // A report about an admin's message, for the organisation's owners, so it never reaches the person it is about
  await db.schema
    .createTable('app.content_report')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('message_id', 'uuid', (column) => column.notNull())
    .addColumn('reported_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('reporter_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('content', 'text', (column) => column.notNull())
    .addColumn('note', 'text')
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema
    .createIndex('content_report_organisation_id')
    .on('app.content_report')
    .columns(['organisation_id', 'created_at'])
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.content_report').execute()
  await db.schema.dropTable('sync.support_conversation').execute()
  await sql`DROP INDEX app.room_support_user`.execute(db)
  await db.schema.alterTable('app.room').dropColumn('support_user_id').execute()
}
