import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  await sql`CREATE TYPE app.notification_level AS ENUM ('all', 'mentions', 'none')`.execute(db)
  await sql`CREATE TYPE app.digest_frequency AS ENUM ('off', 'daily')`.execute(db)

  // Every table here is keyed by the person, so together they cost one bucket however many rows a person has
  await db.schema
    .createTable('sync.room_preference')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('pinned', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('notification_level', sql`app.notification_level`)
    .addColumn('muted_until', 'timestamptz')
    .addColumn('hidden', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('marked_unread', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull())
    .addUniqueConstraint('room_preference_user_room_unique', ['user_id', 'room_id'])
    .execute()

  await db.schema
    .createTable('sync.user_preference')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'uuid', (column) => column.notNull().unique().references('app.user.id'))
    .addColumn('default_notification_level', sql`app.notification_level`, (column) => column.notNull().defaultTo('all'))
    .addColumn('digest', sql`app.digest_frequency`, (column) => column.notNull().defaultTo('daily'))
    .addColumn('quiet_hours_start', 'text')
    .addColumn('quiet_hours_end', 'text')
    .addColumn('language', 'text')
    .addColumn('quick_reactions', 'jsonb')
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull())
    .execute()

  await db.schema
    .createTable('sync.saved_message')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('message_id', 'uuid', (column) => column.notNull())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('remind_at', 'timestamptz')
    .addColumn('saved_at', 'timestamptz', (column) => column.notNull())
    .addUniqueConstraint('saved_message_user_message_unique', ['user_id', 'message_id'])
    .execute()

  await db.schema
    .createTable('sync.hidden_person')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('hidden_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('hidden_person_user_hidden_unique', ['user_id', 'hidden_user_id'])
    .execute()

  await db.schema
    .createIndex('hidden_person_hidden_user_id')
    .on('sync.hidden_person')
    .columns(['hidden_user_id', 'user_id'])
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('sync.hidden_person').execute()
  await db.schema.dropTable('sync.saved_message').execute()
  await db.schema.dropTable('sync.user_preference').execute()
  await db.schema.dropTable('sync.room_preference').execute()
  await sql`DROP TYPE app.digest_frequency`.execute(db)
  await sql`DROP TYPE app.notification_level`.execute(db)
}
