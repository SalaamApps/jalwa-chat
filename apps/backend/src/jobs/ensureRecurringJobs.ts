import type { Kysely } from 'kysely'

import type { Database } from '../database/types.ts'
import JOB_KINDS from './jobKinds.ts'

/**
 * Adds the one row of every recurring job that is missing, keyed by its name. Runs when the backend starts, so a row
 * that was removed by hand comes back.
 */
const ensureRecurringJobs = async (db: Kysely<Database>) => {
  const recurring = [...JOB_KINDS.values()].filter((kind) => kind.everyMs)
  if (recurring.length === 0) return

  await db
    .insertInto('app.job')
    .values(
      recurring.map((kind) => ({
        kind: kind.name,
        lane: kind.lane,
        payload: JSON.stringify({}),
        key: kind.name,
        max_attempts: kind.maxAttempts,
      })),
    )
    .onConflict((conflict) => conflict.column('key').doNothing())
    .execute()
}

export default ensureRecurringJobs
