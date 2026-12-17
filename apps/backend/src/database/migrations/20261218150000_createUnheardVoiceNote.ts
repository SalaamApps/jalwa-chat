import { type Kysely, sql } from 'kysely'

// A voice note that replies to someone waits for them until they play it, so their room list can show the @ even once
// the room is read. Only waiting notes are kept: the row goes when they play it, so each person's rows stay few
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .createTable('sync.unheard_voice_note')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('message_id', 'uuid', (column) => column.notNull())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('unheard_voice_note_user_id').on('sync.unheard_voice_note').column('user_id').execute()
  await db.schema
    .createIndex('unheard_voice_note_message_id')
    .on('sync.unheard_voice_note')
    .column('message_id')
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('sync.unheard_voice_note').execute()
}
