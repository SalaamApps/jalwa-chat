import { describe, expect, it } from 'vitest'

import TooManyRequestsError from '../../../src/errors/TooManyRequestsError.ts'
import consumeRateLimit from '../../../src/rateLimits/consumeRateLimit.ts'
import setupTestDatabase from '../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const ONE_HOUR_MS = 60 * 60 * 1000

describe('consumeRateLimit', () => {
  it('should allow requests up to the limit', async () => {
    for (let index = 0; index < 3; index++) {
      await consumeRateLimit(testDatabase.db, 'up-to-limit', { limit: 3, windowMs: ONE_HOUR_MS })
    }
  })

  it('should refuse the request after the limit, with a time to retry', async () => {
    for (let index = 0; index < 2; index++) {
      await consumeRateLimit(testDatabase.db, 'over-limit', { limit: 2, windowMs: ONE_HOUR_MS })
    }

    const error: unknown = await consumeRateLimit(testDatabase.db, 'over-limit', {
      limit: 2,
      windowMs: ONE_HOUR_MS,
    }).catch((error: unknown) => error)

    expect(error).toBeInstanceOf(TooManyRequestsError)
    expect((error as TooManyRequestsError).retryAfterSeconds).toBeGreaterThan(0)
    expect((error as TooManyRequestsError).retryAfterSeconds).toBeLessThanOrEqual(3600)
  })

  it('should count each key separately', async () => {
    await consumeRateLimit(testDatabase.db, 'key-a', { limit: 1, windowMs: ONE_HOUR_MS })
    await consumeRateLimit(testDatabase.db, 'key-b', { limit: 1, windowMs: ONE_HOUR_MS })
  })

  it('should not let concurrent requests slip under the limit', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        consumeRateLimit(testDatabase.db, 'concurrent', { limit: 4, windowMs: ONE_HOUR_MS }),
      ),
    )

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(4)
  })
})
