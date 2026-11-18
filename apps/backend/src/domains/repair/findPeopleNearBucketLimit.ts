import { sql, type Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'

// The me and my_state streams, one bucket each for everyone
const BUCKETS_PER_PERSON = 2

/**
 * People whose devices sync close to PowerSync's limit of buckets per connection, past which their whole sync fails.
 * Counts what each stream in powersync/sync-config.yaml makes buckets from, so it changes with that file: one per room
 * read in full and per history period, per workspace and organisation they are in, three per workspace they run
 * (admin_state, admin_summary, and admin_content while their devices hold every room), one per organisation they run
 * a workspace of, and one per private thread, task sender room and reviewer room. Rooms opened for receipts are left
 * out, since they come and go.
 */
const findPeopleNearBucketLimit = async (db: Kysely<Database>, threshold: number) => {
  const { rows } = await sql<{ user_id: string; buckets: string }>`
    SELECT user_id, count(*) + ${BUCKETS_PER_PERSON} AS buckets FROM (
      SELECT user_id FROM sync.room_reader
      UNION ALL SELECT user_id FROM sync.member_period
      UNION ALL SELECT user_id FROM sync.workspace_member
      UNION ALL SELECT user_id FROM sync.organisation_member
      UNION ALL SELECT user_id FROM sync.admin_workspace
      UNION ALL SELECT user_id FROM sync.admin_workspace
      UNION ALL SELECT user_id FROM sync.admin_workspace WHERE holds_all
      UNION ALL SELECT user_id FROM (SELECT DISTINCT user_id, organisation_id FROM sync.admin_workspace) AS run_organisation
      UNION ALL SELECT user_id FROM sync.thread_reader
      UNION ALL SELECT user_id FROM sync.task_sender_room
      UNION ALL SELECT user_id FROM sync.admin_room
    ) AS bucket
    GROUP BY user_id
    HAVING count(*) + ${BUCKETS_PER_PERSON} >= ${threshold}
    ORDER BY count(*) DESC
    LIMIT 100
  `.execute(db)
  return rows.map((row) => ({ userId: row.user_id, buckets: Number(row.buckets) }))
}

export default findPeopleNearBucketLimit
