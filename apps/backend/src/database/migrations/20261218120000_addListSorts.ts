import type { Kysely } from 'kysely'

// How the person orders their room list, Saved and Tasks, synced to their other devices. Null is the default order.
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .alterTable('sync.user_preference')
    .addColumn('room_sort', 'text')
    .addColumn('saved_sort', 'text')
    .addColumn('task_sort', 'text')
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema
    .alterTable('sync.user_preference')
    .dropColumn('room_sort')
    .dropColumn('saved_sort')
    .dropColumn('task_sort')
    .execute()
}
