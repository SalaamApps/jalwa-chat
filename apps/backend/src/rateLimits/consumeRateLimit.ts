import { type Kysely, sql } from 'kysely'

import type { Database } from '../database/types.ts'
import TooManyRequestsError from '../errors/TooManyRequestsError.ts'

export type RateLimit = {
  limit: number
  windowMs: number
}

/**
 * Counts one request against `key` in the current fixed window, and throws TooManyRequestsError once the window holds
 * more than `limit`. The count and the check are one statement, so concurrent requests cannot both slip under it.
 */
const consumeRateLimit = async (db: Kysely<Database>, key: string, { limit, windowMs }: RateLimit) => {
  const now = Date.now()
  const windowStartedAt = new Date(now - (now % windowMs))

  const { count } = await db
    .insertInto('app.rate_limit')
    .values({ key, window_started_at: windowStartedAt, count: 1 })
    .onConflict((conflict) =>
      conflict.columns(['key', 'window_started_at']).doUpdateSet({ count: sql`app.rate_limit.count + 1` }),
    )
    .returning('count')
    .executeTakeFirstOrThrow()

  if (count <= limit) return

  const retryAfterSeconds = Math.ceil((windowStartedAt.getTime() + windowMs - now) / 1000)
  throw new TooManyRequestsError(retryAfterSeconds)
}

export default consumeRateLimit
