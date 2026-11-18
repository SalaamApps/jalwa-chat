import { sql } from 'kysely'
import { z } from 'zod'

import removeFileIfUnused from '../../domains/archive/removeFileIfUnused.ts'
import { ARCHIVE_RETENTION_DAYS_MIN } from '../../limits.ts'
import defineJobKind from '../JobKind.ts'

// Small, since each batch holds its files' locks while it empties storage
const BATCH_SIZE = 200
// The rest wait for the next hour's run
const MAX_BATCHES_PER_RUN = 50

/**
 * Every hour: removes what the archive has kept longer than its organisation's retention, and takes each file it
 * pointed at out of storage once nothing else does. A batch whose storage fails is undone and tried again next run.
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
      // One transaction per batch, so entries come back if their files were not all dealt with, and are tried again
      const expired = await db.transaction().execute(async (trx) => {
        const rows = await trx
          .deleteFrom('app.message_revision')
          .where('id', 'in', (eb) =>
            eb
              .selectFrom('app.message_revision as revision')
              .innerJoin('app.room', 'app.room.id', 'revision.room_id')
              .innerJoin('app.organisation', 'app.organisation.id', 'app.room.organisation_id')
              .select('revision.id')
              // The shortest retention allowed, so the index skips everything newer
              .where(
                'revision.created_at',
                '<',
                sql<Date>`now() - make_interval(days => ${ARCHIVE_RETENTION_DAYS_MIN})`,
              )
              .where(
                'revision.created_at',
                '<',
                sql<Date>`now() - app.organisation.archive_retention_days * interval '1 day'`,
              )
              .limit(BATCH_SIZE),
          )
          .returning('stored_file_ids')
          .execute()

        for (const fileId of new Set(rows.flatMap((revision) => revision.stored_file_ids))) {
          await removeFileIfUnused(trx, storage, fileId)
        }
        return rows.length
      })

      if (expired < BATCH_SIZE) return
    }
  },
})

export default expireArchiveJob
