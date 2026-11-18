import { sql, type Transaction } from 'kysely'
import type { z } from 'zod'

import type { Database } from '../database/types.ts'
import type { JobKind } from './JobKind.ts'

type EnqueueOptions = {
  dueAt?: Date
  // A job with a key exists once. Adding it again while it waits keeps the earlier due time. Adding it again while it
  // runs, or after it failed, sets it to run again, so a change made during a run is not missed.
  key?: string
}

/**
 * Adds a job inside the caller's transaction, so the job exists if and only if the change that needs it commits.
 *
 * @example
 * await enqueue(trx, sendEmailJob, { to, subject, text })
 */
const enqueue = async <Schema extends z.ZodType>(
  trx: Transaction<Database>,
  kind: JobKind<Schema>,
  payload: z.input<Schema>,
  { dueAt, key }: EnqueueOptions = {},
) => {
  const parsed: unknown = kind.schema.parse(payload)

  await trx
    .insertInto('app.job')
    .values({
      kind: kind.name,
      lane: kind.lane,
      payload: JSON.stringify(parsed),
      key: key ?? null,
      max_attempts: kind.maxAttempts,
      ...(dueAt ? { due_at: dueAt } : {}),
    })
    .onConflict((conflict) =>
      conflict.column('key').doUpdateSet({
        due_at: sql<Date>`
          CASE WHEN app.job.failed_at IS NULL AND (app.job.locked_until IS NULL OR app.job.locked_until < ${new Date()})
          THEN LEAST(app.job.due_at, excluded.due_at)
          ELSE excluded.due_at END
        `,
        // Back to 0 tells a run in progress that the job was added again, so it keeps the row rather than deleting it
        attempts: 0,
        failed_at: null,
      }),
    )
    .execute()
}

export default enqueue
