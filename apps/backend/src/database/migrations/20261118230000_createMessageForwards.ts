import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // On by default. Support conversations never allow it, whatever this says.
  await db.schema
    .alterTable('app.room')
    .addColumn('allow_forwarding', 'boolean', (column) => column.notNull().defaultTo(true))
    .execute()
  await db.schema
    .alterTable('sync.user_room')
    .addColumn('allow_forwarding', 'boolean', (column) => column.notNull().defaultTo(true))
    .execute()

  // Beside a forwarded copy: who wrote the original, where and when. The source room's name is never copied.
  await db.schema
    .createTable('sync.message_forward')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('message_id', 'uuid', (column) => column.notNull().unique())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('original_message_id', 'uuid', (column) => column.notNull())
    .addColumn('original_room_id', 'uuid', (column) => column.notNull())
    .addColumn('original_author_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('original_author_name', 'text')
    .addColumn('original_created_at', 'timestamptz', (column) => column.notNull())
    .execute()

  await db.schema
    .createIndex('message_forward_original_message_id')
    .on('sync.message_forward')
    .column('original_message_id')
    .execute()
  await sql`CREATE INDEX message_forward_room_id ON sync.message_forward (room_id)`.execute(db)
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('sync.message_forward').execute()
  await db.schema.alterTable('sync.user_room').dropColumn('allow_forwarding').execute()
  await db.schema.alterTable('app.room').dropColumn('allow_forwarding').execute()
}
