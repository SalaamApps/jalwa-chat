import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .createTable('sync.poll')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('message_id', 'uuid', (column) => column.notNull().unique())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('question', 'text', (column) => column.notNull())
    .addColumn('options', 'jsonb', (column) => column.notNull())
    .addColumn('allows_multiple', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('closes_at', 'timestamptz')
    .addColumn('closed_at', 'timestamptz')
    .addColumn('closed_by_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema
    .createTable('sync.poll_vote')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('poll_id', 'uuid', (column) => column.notNull().references('sync.poll.id').onDelete('cascade'))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('option_ids', 'jsonb', (column) => column.notNull())
    .addColumn('voted_at', 'timestamptz', (column) => column.notNull())
    .addUniqueConstraint('poll_vote_poll_user_unique', ['poll_id', 'user_id'])
    .execute()

  await db.schema
    .createTable('sync.message_pin')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('message_id', 'uuid', (column) => column.notNull().unique())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('pinned_by_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('pinned_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('message_pin_room_id').on('sync.message_pin').column('room_id').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('sync.message_pin').execute()
  await db.schema.dropTable('sync.poll_vote').execute()
  await db.schema.dropTable('sync.poll').execute()
}
