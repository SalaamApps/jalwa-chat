import type { Transaction } from 'kysely'
import type { z } from 'zod'

import type { Database } from '../database/types.ts'
import type { JobKind } from './JobKind.ts'

type EnqueueOptions = {
  dueAt?: Date
  // A job with a key exists once. Adding another with the same key changes nothing.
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
    .onConflict((conflict) => conflict.column('key').doNothing())
    .execute()
}

export default enqueue
