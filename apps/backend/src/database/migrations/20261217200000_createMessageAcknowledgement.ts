import { type Kysely, sql } from 'kysely'

// Who has acknowledged an @important message, one row each, synced like its reactions
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .createTable('sync.message_acknowledgement')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('message_id', 'uuid', (column) => column.notNull())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('room_period_id', 'uuid')
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('acknowledged_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema
    .createIndex('message_acknowledgement_room_id')
    .on('sync.message_acknowledgement')
    .column('room_id')
    .execute()
  await db.schema
    .createIndex('message_acknowledgement_message_id')
    .on('sync.message_acknowledgement')
    .column('message_id')
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('sync.message_acknowledgement').execute()
}
