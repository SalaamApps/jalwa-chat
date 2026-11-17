import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  await sql`CREATE TYPE app.room_event_type AS ENUM ('member_joined', 'member_left')`.execute(db)
  await sql`CREATE TYPE app.message_revision_reason AS ENUM ('edited', 'deleted', 'expired')`.execute(db)

  // The id is made on the device, so the row it writes is the row that syncs back. A message may be removed by
  // auto-delete, so nothing that names a message id has a foreign key to it.
  await db.schema
    .createTable('sync.message')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('seq', 'bigint', (column) => column.notNull())
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('author_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('content', 'text', (column) => column.notNull())
    .addColumn('reply_to_message_id', 'uuid')
    .addColumn('thread_id', 'uuid')
    .addColumn('client_created_at', 'timestamptz', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('edited_at', 'timestamptz')
    .addColumn('deleted_at', 'timestamptz')
    .addUniqueConstraint('message_room_seq_unique', ['room_id', 'seq'])
    .execute()

  await db.schema.createIndex('message_thread_seq').on('sync.message').columns(['thread_id', 'seq']).execute()

  await db.schema
    .createTable('sync.room_event')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('seq', 'bigint', (column) => column.notNull())
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('type', sql`app.room_event_type`, (column) => column.notNull())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('room_event_room_seq_unique', ['room_id', 'seq'])
    .execute()

  await db.schema
    .createTable('app.message_revision')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('message_id', 'uuid', (column) => column.notNull())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('author_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('content', 'text', (column) => column.notNull())
    .addColumn('reason', sql`app.message_revision_reason`, (column) => column.notNull())
    .addColumn('revised_by_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('message_revision_message_id').on('app.message_revision').column('message_id').execute()
  await db.schema.createIndex('message_revision_room_id').on('app.message_revision').column('room_id').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.message_revision').execute()
  await db.schema.dropTable('sync.room_event').execute()
  await db.schema.dropTable('sync.message').execute()
  await sql`DROP TYPE app.message_revision_reason`.execute(db)
  await sql`DROP TYPE app.room_event_type`.execute(db)
}
