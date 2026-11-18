import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // Who each message mentions, for pushes and reminders. Never synced: the device counts mentions from the text.
  await db.schema
    .createTable('app.mention')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('message_id', 'uuid', (column) => column.notNull())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    // Empty for everyone who can read the message, from @all or @important
    .addColumn('user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('important', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('mention_message_id').on('app.mention').column('message_id').execute()
  await db.schema.createIndex('mention_user_id').on('app.mention').column('user_id').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.mention').execute()
}
