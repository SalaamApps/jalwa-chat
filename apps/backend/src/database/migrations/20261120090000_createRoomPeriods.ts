import { type Kysely, sql } from 'kysely'

// Every row a room's streams send carries the period it belongs to, so someone added from when they join gets only
// the periods they may read. Empty until the room has its first period.
const ROWS_WITH_A_PERIOD = [
  'sync.message',
  'sync.room_event',
  'sync.attachment',
  'sync.message_reaction',
  'sync.poll',
  'sync.poll_vote',
  'sync.message_pin',
  'sync.message_forward',
  'sync.room_member',
]

export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .createTable('app.room_period')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('start_seq', 'bigint', (column) => column.notNull())
    .addColumn('started_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('room_period_room_start_seq_unique', ['room_id', 'start_seq'])
    .execute()

  await db.schema
    .alterTable('app.room')
    .addColumn('current_period_id', 'uuid', (column) => column.references('app.room_period.id'))
    .execute()

  // Empty for a source that gives the room in full
  await db.schema
    .alterTable('app.room_member_source')
    .addColumn('from_period_id', 'uuid', (column) => column.references('app.room_period.id'))
    .execute()

  await db.schema
    .createTable('sync.member_period')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('room_period_id', 'uuid', (column) => column.notNull().references('app.room_period.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('sees_receipts', 'boolean', (column) => column.notNull().defaultTo(true))
    .addUniqueConstraint('member_period_period_user_unique', ['room_period_id', 'user_id'])
    .execute()

  await db.schema.createIndex('member_period_user_id').on('sync.member_period').column('user_id').execute()
  await db.schema.createIndex('member_period_room_id').on('sync.member_period').column('room_id').execute()

  for (const table of ROWS_WITH_A_PERIOD) {
    await db.schema.alterTable(table).addColumn('room_period_id', 'uuid').execute()
  }
}

export const down = async (db: Kysely<unknown>) => {
  for (const table of ROWS_WITH_A_PERIOD) {
    await db.schema.alterTable(table).dropColumn('room_period_id').execute()
  }

  await db.schema.dropTable('sync.member_period').execute()
  await db.schema.alterTable('app.room_member_source').dropColumn('from_period_id').execute()
  await db.schema.alterTable('app.room').dropColumn('current_period_id').execute()
  await db.schema.dropTable('app.room_period').execute()
}
