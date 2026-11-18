import { sql, type Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'

/**
 * People whose devices sync close to PowerSync's limit of buckets per connection, past which their whole sync fails.
 * Counts what the streams make buckets from: one per room read in full, per history period, per workspace and
 * organisation, per workspace run, and per private thread, task sender and reviewer room.
 */
const findPeopleNearBucketLimit = async (db: Kysely<Database>, threshold: number) => {
  const { rows } = await sql<{ user_id: string; buckets: string }>`
    SELECT user_id, count(*) AS buckets FROM (
      SELECT user_id FROM sync.room_reader
      UNION ALL SELECT user_id FROM sync.member_period
      UNION ALL SELECT user_id FROM sync.workspace_member
      UNION ALL SELECT user_id FROM sync.organisation_member
      UNION ALL SELECT user_id FROM sync.admin_workspace
      UNION ALL SELECT user_id FROM sync.admin_workspace
      UNION ALL SELECT user_id FROM sync.thread_reader
      UNION ALL SELECT user_id FROM sync.task_sender_room
      UNION ALL SELECT user_id FROM sync.admin_room
    ) AS bucket
    GROUP BY user_id
    HAVING count(*) >= ${threshold}
    ORDER BY count(*) DESC
    LIMIT 100
  `.execute(db)
  return rows.map((row) => ({ userId: row.user_id, buckets: Number(row.buckets) }))
}

export default findPeopleNearBucketLimit
