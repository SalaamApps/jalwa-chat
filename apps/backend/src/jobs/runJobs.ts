import { sql } from 'kysely'

import type { JobLane } from '../database/types.ts'
import type { JobContext } from './JobContext.ts'
import JOB_KINDS from './jobKinds.ts'
import raiseAlert from './raiseAlert.ts'

const ERROR_MAX_LENGTH = 2000

// Times come from the database's clock, which also stamps jobs as they are added, so a job is never early or late by
// the gap between two machines' clocks
const fromNow = (ms: number) => sql<Date>`now() + ${ms} * interval '1 millisecond'`

type RunJobs = {
  lane: JobLane
  limit: number
}

/**
 * Runs up to `limit` due jobs of one lane, taking each just before it runs, so its lease starts when it does and a job
 * waiting behind slow ones is never taken by a second instance. A job that succeeds is deleted. One that fails runs
 * again after its kind's backoff, until it runs out of attempts and is kept, marked failed, for someone to look at. A
 * keyed job added again while it ran stays, and runs again. Returns how many jobs ran.
 */
const runJobs = async (context: JobContext, { lane, limit }: RunJobs): Promise<number> => {
  // A job due again during this turn, such as one added again while it ran, waits for the next turn
  const takenIds: string[] = []
  while (takenIds.length < limit) {
    const job = await takeNextJob(context, lane, takenIds)
    if (!job) break

    takenIds.push(job.id)
    await runJob(context, job)
  }

  return takenIds.length
}

export default runJobs

// Takes the lane's next due job and starts its lease, or returns null. FOR UPDATE SKIP LOCKED lets several instances
// share the table, each job running once.
const takeNextJob = (context: JobContext, lane: JobLane, skipIds: string[]) =>
  context.db.transaction().execute(async (trx) => {
    const job = await trx
      .selectFrom('app.job')
      .selectAll()
      .where('lane', '=', lane)
      .where('failed_at', 'is', null)
      .where('due_at', '<=', sql<Date>`now()`)
      .where((eb) => eb.or([eb('locked_until', 'is', null), eb('locked_until', '<', sql<Date>`now()`)]))
      .$if(skipIds.length > 0, (query) => query.where('id', 'not in', skipIds))
      .orderBy('due_at')
      .limit(1)
      .forUpdate()
      .skipLocked()
      .executeTakeFirst()
    if (!job) return null

    const leaseMs = JOB_KINDS.get(job.kind)?.leaseMs ?? 60 * 1000
    await trx
      .updateTable('app.job')
      .set((eb) => ({ locked_until: fromNow(leaseMs), attempts: eb('attempts', '+', 1) }))
      .where('id', '=', job.id)
      .execute()

    return { ...job, attempts: job.attempts + 1 }
  })

type TakenJob = NonNullable<Awaited<ReturnType<typeof takeNextJob>>>

const runJob = async (context: JobContext, job: TakenJob) => {
  const kind = JOB_KINDS.get(job.kind)

  try {
    if (!kind) throw new Error(`No job kind called ${job.kind}`)
    await kind.run(context, kind.schema.parse(job.payload))

    if (kind.everyMs) {
      await context.db
        .updateTable('app.job')
        .set({ due_at: fromNow(kind.everyMs), attempts: 0, locked_until: null, last_error: null })
        .where('id', '=', job.id)
        .execute()
    } else {
      const deleted = await context.db
        .deleteFrom('app.job')
        .where('id', '=', job.id)
        .where('attempts', '=', job.attempts)
        .executeTakeFirst()
      if (deleted.numDeletedRows === 0n) await releaseAddedAgain(context, job.id)
    }
  } catch (error) {
    const message = (error instanceof Error ? (error.stack ?? error.message) : String(error)).slice(0, ERROR_MAX_LENGTH)
    // A recurring job never runs out of attempts, so a failure cannot end its chain
    const outOfAttempts = !kind?.everyMs && job.attempts >= job.max_attempts
    console.error(`[JOBS] ${job.kind} failed on attempt ${job.attempts}`, error)

    const updated = await context.db
      .updateTable('app.job')
      .set({
        locked_until: null,
        last_error: message,
        ...(outOfAttempts
          ? { failed_at: sql<Date>`now()` }
          : { due_at: fromNow(kind?.backoffMs(job.attempts) ?? 60 * 1000) }),
      })
      .where('id', '=', job.id)
      .where('attempts', '=', job.attempts)
      .executeTakeFirst()
    if (updated.numUpdatedRows === 0n) await releaseAddedAgain(context, job.id)
    if (outOfAttempts && kind?.alertOnFailure) {
      await raiseAlert(context, `The ${job.kind} job failed for good`, {
        jobId: job.id,
        error: message.slice(0, 500),
      })
    }
  }
}

// A keyed job added again during its run has its attempts back at 0. It stays, and runs again once due.
const releaseAddedAgain = async (context: JobContext, jobId: string) => {
  await context.db.updateTable('app.job').set({ locked_until: null }).where('id', '=', jobId).execute()
}
