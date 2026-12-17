import type { Kysely } from 'kysely'

// A room where only admins post can hide its members from each other: their rows then reach only the room's admins
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .alterTable('app.room')
    .addColumn('members_hidden', 'boolean', (column) => column.notNull().defaultTo(false))
    .execute()
  await db.schema
    .alterTable('sync.user_room')
    .addColumn('members_hidden', 'boolean', (column) => column.notNull().defaultTo(false))
    .execute()
  await db.schema
    .alterTable('sync.room_member')
    .addColumn('hidden_from_members', 'boolean', (column) => column.notNull().defaultTo(false))
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('sync.room_member').dropColumn('hidden_from_members').execute()
  await db.schema.alterTable('sync.user_room').dropColumn('members_hidden').execute()
  await db.schema.alterTable('app.room').dropColumn('members_hidden').execute()
}
