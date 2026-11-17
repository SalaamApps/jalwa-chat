import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // One table for rooms and threads. A cursor only moves forward.
  await db.schema
    .createTable('sync.read_cursor')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('thread_id', 'uuid')
    .addColumn('read_seq', 'bigint', (column) => column.notNull().defaultTo(0))
    .addColumn('received_seq', 'bigint', (column) => column.notNull().defaultTo(0))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await sql`
    CREATE UNIQUE INDEX read_cursor_user_room_thread_unique ON sync.read_cursor (user_id, room_id, thread_id)
    NULLS NOT DISTINCT
  `.execute(db)
  await db.schema.createIndex('read_cursor_room_id').on('sync.read_cursor').column('room_id').execute()

  // How far each member has read and received a room, for the ticks. Projected from the cursors.
  await db.schema
    .createTable('sync.room_receipt')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('read_seq', 'bigint', (column) => column.notNull())
    .addColumn('received_seq', 'bigint', (column) => column.notNull())
    .addUniqueConstraint('room_receipt_room_user_unique', ['room_id', 'user_id'])
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('sync.room_receipt').execute()
  await db.schema.dropTable('sync.read_cursor').execute()
}
