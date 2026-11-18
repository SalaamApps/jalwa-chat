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
 * Takes the due jobs of one lane and runs them. Taking them is one statement with FOR UPDATE SKIP LOCKED, so several
 * instances share the table and each job runs once. A job that succeeds is deleted. One that fails runs again after
 * its kind's backoff, until it runs out of attempts and is kept, marked failed, for someone to look at. A keyed job
 * added again while it ran stays, and runs again. Returns how many jobs ran.
 */
const runJobs = async (context: JobContext, { lane, limit }: RunJobs): Promise<number> => {
  const jobs = await context.db.transaction().execute(async (trx) => {
    const due = await trx
      .selectFrom('app.job')
      .selectAll()
      .where('lane', '=', lane)
      .where('failed_at', 'is', null)
      .where('due_at', '<=', sql<Date>`now()`)
      .where((eb) => eb.or([eb('locked_until', 'is', null), eb('locked_until', '<', sql<Date>`now()`)]))
      .orderBy('due_at')
      .limit(limit)
      .forUpdate()
      .skipLocked()
      .execute()

    for (const job of due) {
      const leaseMs = JOB_KINDS.get(job.kind)?.leaseMs ?? 60 * 1000
      await trx
        .updateTable('app.job')
        .set((eb) => ({ locked_until: fromNow(leaseMs), attempts: eb('attempts', '+', 1) }))
        .where('id', '=', job.id)
        .execute()
    }

    return due.map((job) => ({ ...job, attempts: job.attempts + 1 }))
  })

  for (const job of jobs) {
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
      const message = (error instanceof Error ? (error.stack ?? error.message) : String(error)).slice(
        0,
        ERROR_MAX_LENGTH,
      )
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

  return jobs.length
}

export default runJobs

// A keyed job added again during its run has its attempts back at 0. It stays, and runs again once due.
const releaseAddedAgain = async (context: JobContext, jobId: string) => {
  await context.db.updateTable('app.job').set({ locked_until: null }).where('id', '=', jobId).execute()
}
