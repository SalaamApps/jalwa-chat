import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // Off when admins' devices hold only the rooms they joined and opened, with a summary of the rest
  await db.schema
    .alterTable('app.workspace')
    .addColumn('admins_hold_all', 'boolean', (column) => column.notNull().defaultTo(true))
    .execute()

  // An admin opening a room they have not joined, in a workspace that limits what admins hold. Gives them a reader row
  // until 14 days after they last opened it.
  await db.schema
    .createTable('app.room_opened')
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('last_opened_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint('room_opened_pkey', ['user_id', 'room_id'])
    .execute()

  await db.schema.createIndex('room_opened_room_id').on('app.room_opened').column('room_id').execute()
  await db.schema.createIndex('room_opened_last_opened_at').on('app.room_opened').column('last_opened_at').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.room_opened').execute()
  await db.schema.alterTable('app.workspace').dropColumn('admins_hold_all').execute()
}
