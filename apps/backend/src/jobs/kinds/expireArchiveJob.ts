import { sql } from 'kysely'
import { z } from 'zod'

import removeFileIfUnused from '../../domains/archive/removeFileIfUnused.ts'
import defineJobKind from '../JobKind.ts'

const BATCH_SIZE = 1000
// The rest wait for the next hour's run
const MAX_BATCHES_PER_RUN = 50

/**
 * Every hour: removes what the archive has kept longer than its organisation's retention, then takes each file it
 * pointed at out of storage once nothing else does. A file that fails is logged and stays, and is tried again the
 * next time an archived message that pointed at it expires, or by the daily repair.
 */
const expireArchiveJob = defineJobKind({
  name: 'expire_archive',
  lane: 'bulk',
  schema: z.object({}),
  maxAttempts: 3,
  leaseMs: 30 * 60 * 1000, // 30 mins
  backoffMs: () => 5 * 60 * 1000, // 5 mins
  everyMs: 60 * 60 * 1000, // 1 hour
  run: async ({ db, storage }) => {
    for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch++) {
      const expired = await db
        .deleteFrom('app.message_revision')
        .where('id', 'in', (eb) =>
          eb
            .selectFrom('app.message_revision as revision')
            .innerJoin('app.room', 'app.room.id', 'revision.room_id')
            .innerJoin('app.organisation', 'app.organisation.id', 'app.room.organisation_id')
            .select('revision.id')
            .where(
              'revision.created_at',
              '<',
              sql<Date>`now() - app.organisation.archive_retention_days * interval '1 day'`,
            )
            .limit(BATCH_SIZE),
        )
        .returning('stored_file_ids')
        .execute()

      for (const fileId of new Set(expired.flatMap((revision) => revision.stored_file_ids))) {
        try {
          await removeFileIfUnused(db, storage, fileId)
        } catch (error) {
          console.error('[JOBS] Could not remove an archived file', fileId, error)
        }
      }

      if (expired.length < BATCH_SIZE) return
    }
  },
})

export default expireArchiveJob
