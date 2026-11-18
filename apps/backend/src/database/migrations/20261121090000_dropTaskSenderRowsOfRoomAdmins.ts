import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // Someone with a room's admin_room row reads every thread of it, so their sender row for it only cost a bucket. The
  // projection no longer writes these, and taking them out here keeps the daily repair from reporting them as drift.
  await sql`
    DELETE FROM sync.task_sender_room AS sender
    USING sync.admin_room AS admin
    WHERE admin.user_id = sender.user_id AND admin.room_id = sender.room_id
  `.execute(db)
}

// Nothing to put back: older code writes the rows again on its next daily repair
export const down = async () => {}
