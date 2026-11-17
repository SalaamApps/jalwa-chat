import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // One per person per message. The id is made on the device from that key, so two devices write the same row.
  await db.schema
    .createTable('sync.message_reaction')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('message_id', 'uuid', (column) => column.notNull())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('emoji', 'text', (column) => column.notNull())
    .addColumn('reacted_at', 'timestamptz', (column) => column.notNull())
    .addUniqueConstraint('message_reaction_message_user_unique', ['message_id', 'user_id'])
    .execute()

  await sql`CREATE INDEX message_reaction_room_id ON sync.message_reaction (room_id)`.execute(db)
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('sync.message_reaction').execute()
}
