import { type Kysely, sql } from 'kysely'

// A message its author wrote to go out later. Synced to its author only, and posted by a job at send_at.
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .createTable('sync.scheduled_message')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('content', 'text', (column) => column.notNull())
    .addColumn('reply_to_message_id', 'uuid')
    .addColumn('thread_id', 'uuid')
    .addColumn('send_at', 'timestamptz', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('scheduled_message_user_id').on('sync.scheduled_message').column('user_id').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('sync.scheduled_message').execute()
}
