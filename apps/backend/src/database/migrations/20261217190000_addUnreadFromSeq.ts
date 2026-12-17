import type { Kysely } from 'kysely'

// The message a room was marked unread from, so it opens there
export const up = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('sync.room_preference').addColumn('unread_from_seq', 'integer').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('sync.room_preference').dropColumn('unread_from_seq').execute()
}
