import { type Kysely, sql } from 'kysely'

// An event posted in a room, such as a meeting, part of its message like a poll, with the reminders it sends before it
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .createTable('sync.calendar_event')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('message_id', 'uuid', (column) => column.notNull().unique())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('room_period_id', 'uuid')
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('author_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('title', 'text', (column) => column.notNull())
    .addColumn('location', 'text')
    .addColumn('starts_at', 'timestamptz', (column) => column.notNull())
    .addColumn('ends_at', 'timestamptz')
    .addColumn('reminder_minutes', 'jsonb', (column) => column.notNull().defaultTo(sql`'[]'::jsonb`))
    .addColumn('reminds_everyone', 'boolean', (column) => column.notNull().defaultTo(true))
    .addColumn('cancelled_at', 'timestamptz')
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('calendar_event_room_id').on('sync.calendar_event').column('room_id').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('sync.calendar_event').execute()
}
