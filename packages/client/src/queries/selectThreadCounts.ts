import type { Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// How many replies each thread in a room has, a task's private threads one by one
const selectThreadCounts = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db
    .selectFrom('message')
    .select(({ fn }) => ['thread_id', 'thread_user_id', fn.countAll<number>().as('replies')])
    .where('room_id', '=', roomId)
    .where('thread_id', 'is not', null)
    .where('deleted_at', 'is', null)
    .groupBy(['thread_id', 'thread_user_id'])
    .$narrowType<{ thread_id: NotNull }>()

export default selectThreadCounts
