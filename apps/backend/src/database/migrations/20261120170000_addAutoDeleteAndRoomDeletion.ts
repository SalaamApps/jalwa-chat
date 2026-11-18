import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // How long a message stays before it is archived and removed, and the day the whole room deletes itself
  await db.schema
    .alterTable('app.room')
    .addColumn('auto_delete_hours', 'integer', (column) => column.check(sql`auto_delete_hours > 0`))
    .addColumn('delete_at', 'timestamptz')
    .execute()
  await sql`
    CREATE INDEX room_delete_at ON app.room (delete_at) WHERE delete_at IS NOT NULL AND deleted_at IS NULL
  `.execute(db)

  // Copied onto each room list entry, so the app can say when messages and the room go
  await db.schema
    .alterTable('sync.user_room')
    .addColumn('auto_delete_hours', 'integer')
    .addColumn('delete_at', 'timestamptz')
    .execute()

  // Set when it is posted in a room with auto-delete, from the room's setting then
  await db.schema.alterTable('sync.message').addColumn('expires_at', 'timestamptz').execute()
  await sql`CREATE INDEX message_expires_at ON sync.message (expires_at) WHERE expires_at IS NOT NULL`.execute(db)

  // Removing a message removes everyone's saves of it
  await db.schema.createIndex('saved_message_message_id').on('sync.saved_message').column('message_id').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropIndex('sync.saved_message_message_id').execute()
  await db.schema.dropIndex('sync.message_expires_at').execute()
  await db.schema.alterTable('sync.message').dropColumn('expires_at').execute()
  await db.schema.alterTable('sync.user_room').dropColumn('auto_delete_hours').dropColumn('delete_at').execute()
  await db.schema.dropIndex('app.room_delete_at').execute()
  await db.schema.alterTable('app.room').dropColumn('auto_delete_hours').dropColumn('delete_at').execute()
}
