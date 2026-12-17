import { type Kysely, sql } from 'kysely'

// When a room was made and by whom, which its details show to the people who run it
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .alterTable('sync.user_room')
    .addColumn('created_at', 'timestamptz')
    .addColumn('created_by_user_id', 'uuid')
    .execute()

  await sql`
    UPDATE sync.user_room SET created_at = room.created_at, created_by_user_id = room.created_by_user_id
    FROM app.room AS room WHERE room.id = sync.user_room.room_id
  `.execute(db)
  await db.schema
    .alterTable('sync.user_room')
    .alterColumn('created_at', (column) => column.setNotNull())
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('sync.user_room').dropColumn('created_at').dropColumn('created_by_user_id').execute()
}
