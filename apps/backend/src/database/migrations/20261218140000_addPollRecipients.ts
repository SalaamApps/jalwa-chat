import { type Kysely, sql } from 'kysely'

// A poll can ask people to vote, as a task asks them to do something: everyone in the room or chosen people, kept in
// poll_recipient as todo_recipient keeps a task's
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .alterTable('sync.poll')
    .addColumn('asks_votes', 'boolean', (column) => column.notNull().defaultTo(false))
    // The people it asks, or null for everyone in the room
    .addColumn('chosen_user_ids', 'jsonb')
    .execute()

  // Joining or leaving a room or workspace works out again which of its open polls ask the person
  await sql`CREATE INDEX poll_asking_room_id ON sync.poll (room_id) WHERE asks_votes AND closed_at IS NULL`.execute(db)
  await sql`CREATE INDEX poll_asking_workspace_id ON sync.poll (workspace_id) WHERE asks_votes AND closed_at IS NULL`.execute(
    db,
  )

  await db.schema
    .createTable('sync.poll_recipient')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('poll_id', 'uuid', (column) => column.notNull())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('room_period_id', 'uuid')
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addUniqueConstraint('poll_recipient_poll_user_unique', ['poll_id', 'user_id'])
    .execute()

  await db.schema.createIndex('poll_recipient_room_id').on('sync.poll_recipient').column('room_id').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('sync.poll_recipient').execute()
  await sql`DROP INDEX sync.poll_asking_room_id`.execute(db)
  await sql`DROP INDEX sync.poll_asking_workspace_id`.execute(db)
  await db.schema.alterTable('sync.poll').dropColumn('asks_votes').dropColumn('chosen_user_ids').execute()
}
