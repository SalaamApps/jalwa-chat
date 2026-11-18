import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import JOB_KINDS from '../../../src/jobs/jobKinds.ts'
import enqueue from '../../../src/jobs/enqueue.ts'
import ensureRecurringJobs from '../../../src/jobs/ensureRecurringJobs.ts'
import defineJobKind from '../../../src/jobs/JobKind.ts'
import runJobs from '../../../src/jobs/runJobs.ts'
import createRecordingMailer from '../../harness/createRecordingMailer.ts'
import createTestStorage from '../../harness/createTestStorage.ts'
import setupTestDatabase from '../../harness/setupTestDatabase.ts'
import createRecordingPushSender from '../../harness/createRecordingPushSender.ts'

const testDatabase = setupTestDatabase()

const ran: string[] = []
let failuresLeft = 0

const testJob = defineJobKind({
  name: 'test_job',
  lane: 'urgent',
  schema: z.object({ label: z.string() }),
  maxAttempts: 2,
  leaseMs: 60_000,
  backoffMs: () => 0,
  run: ({ db }, { label }) => {
    if (failuresLeft > 0) {
      failuresLeft -= 1
      return Promise.reject(new Error(`failing ${label}`))
    }
    ran.push(label)
    return db
      .selectFrom('app.job')
      .select('id')
      .limit(1)
      .execute()
      .then(() => undefined)
  },
})

const bulkJob = defineJobKind({ ...testJob, name: 'test_bulk_job', lane: 'bulk' })

// Adds itself again on its first run, as a read cursor moving during a receipts update does
let addedAgainDuringRun = false
const addsItselfAgainJob = defineJobKind({
  ...testJob,
  name: 'test_adds_itself_again_job',
  run: async ({ db }, { label }) => {
    ran.push(label)
    if (addedAgainDuringRun) return
    addedAgainDuringRun = true
    await db.transaction().execute((trx) => enqueue(trx, addsItselfAgainJob, { label }, { key: 'test:again' }))
  },
})

// A slow job, and a job with a short lease due behind it
const slowJob = defineJobKind({
  ...testJob,
  name: 'test_slow_job',
  run: async (_context, { label }) => {
    await new Promise((resolve) => setTimeout(resolve, 400))
    ran.push(label)
  },
})
const shortLeaseJob = defineJobKind({ ...testJob, name: 'test_short_lease_job', leaseMs: 100 })

JOB_KINDS.set(testJob.name, testJob)
JOB_KINDS.set(slowJob.name, slowJob)
JOB_KINDS.set(shortLeaseJob.name, shortLeaseJob)
JOB_KINDS.set(bulkJob.name, bulkJob)
JOB_KINDS.set(addsItselfAgainJob.name, addsItselfAgainJob)

const context = () => ({
  db: testDatabase.db,
  mailer: createRecordingMailer(),
  storage: createTestStorage(),
  push: createRecordingPushSender().push,
})

const readJobs = () => testDatabase.db.selectFrom('app.job').selectAll().where('kind', 'like', 'test_%').execute()

describe('runJobs', () => {
  it('should run a due job once and delete it', async () => {
    await testDatabase.db.transaction().execute((trx) => enqueue(trx, testJob, { label: 'once' }))

    await runJobs(context(), { lane: 'urgent', limit: 10 })
    await runJobs(context(), { lane: 'urgent', limit: 10 })

    expect(ran.filter((label) => label === 'once')).toHaveLength(1)
    expect(await readJobs()).toEqual([])
  })

  it('should not run a job before it is due', async () => {
    await testDatabase.db
      .transaction()
      .execute((trx) => enqueue(trx, testJob, { label: 'later' }, { dueAt: new Date(Date.now() + 60_000) }))

    await runJobs(context(), { lane: 'urgent', limit: 10 })

    expect(ran).not.toContain('later')
    await testDatabase.db.deleteFrom('app.job').where('kind', '=', 'test_job').execute()
  })

  it('should add a job only if the transaction that adds it commits', async () => {
    await testDatabase.db
      .transaction()
      .execute(async (trx) => {
        await enqueue(trx, testJob, { label: 'rolled-back' })
        throw new Error('the change failed')
      })
      .catch(() => undefined)

    expect(await readJobs()).toEqual([])
  })

  it('should keep one job per key', async () => {
    await testDatabase.db.transaction().execute(async (trx) => {
      await enqueue(trx, testJob, { label: 'keyed' }, { key: 'test:one' })
      await enqueue(trx, testJob, { label: 'keyed again' }, { key: 'test:one' })
    })

    expect(await readJobs()).toHaveLength(1)
    await testDatabase.db.deleteFrom('app.job').where('kind', '=', 'test_job').execute()
  })

  it('should keep the earlier due time when a keyed job is added again while it waits', async () => {
    const soon = new Date(Date.now() + 60_000)
    await testDatabase.db.transaction().execute(async (trx) => {
      await enqueue(trx, testJob, { label: 'waiting' }, { key: 'test:waiting', dueAt: new Date(Date.now() + 120_000) })
      await enqueue(trx, testJob, { label: 'waiting' }, { key: 'test:waiting', dueAt: soon })
      await enqueue(trx, testJob, { label: 'waiting' }, { key: 'test:waiting', dueAt: new Date(Date.now() + 180_000) })
    })

    const jobs = await readJobs()
    expect(jobs).toHaveLength(1)
    expect(jobs[0]?.due_at.getTime()).toBe(soon.getTime())
    await testDatabase.db.deleteFrom('app.job').where('kind', '=', 'test_job').execute()
  })

  it('should run a keyed job again when it is added again during its run', async () => {
    await testDatabase.db
      .transaction()
      .execute((trx) => enqueue(trx, addsItselfAgainJob, { label: 'again' }, { key: 'test:again' }))

    await runJobs(context(), { lane: 'urgent', limit: 10 })
    expect(await readJobs()).toEqual([expect.objectContaining({ attempts: 0, locked_until: null })])

    await runJobs(context(), { lane: 'urgent', limit: 10 })
    expect(ran.filter((label) => label === 'again')).toHaveLength(2)
    expect(await readJobs()).toEqual([])
  })

  it('should run a failed keyed job again when it is added again', async () => {
    failuresLeft = 2
    await testDatabase.db
      .transaction()
      .execute((trx) => enqueue(trx, testJob, { label: 'failed then added' }, { key: 'test:failed' }))
    await runJobs(context(), { lane: 'urgent', limit: 10 })
    await runJobs(context(), { lane: 'urgent', limit: 10 })
    expect((await readJobs())[0]?.failed_at).toBeInstanceOf(Date)

    await testDatabase.db
      .transaction()
      .execute((trx) => enqueue(trx, testJob, { label: 'failed then added' }, { key: 'test:failed' }))
    await runJobs(context(), { lane: 'urgent', limit: 10 })

    expect(ran).toContain('failed then added')
    expect(await readJobs()).toEqual([])
  })

  it('should try a failing job again, then mark it failed once out of attempts', async () => {
    failuresLeft = 5
    await testDatabase.db.transaction().execute((trx) => enqueue(trx, testJob, { label: 'flaky' }))

    await runJobs(context(), { lane: 'urgent', limit: 10 })
    expect((await readJobs())[0]).toMatchObject({ attempts: 1, failed_at: null })

    await runJobs(context(), { lane: 'urgent', limit: 10 })
    const [job] = await readJobs()
    expect(job?.failed_at).toBeInstanceOf(Date)
    expect(job?.last_error).toContain('failing flaky')

    await runJobs(context(), { lane: 'urgent', limit: 10 })
    expect(ran).not.toContain('flaky')
    failuresLeft = 0
    await testDatabase.db.deleteFrom('app.job').where('kind', '=', 'test_job').execute()
  })

  it('should run each job once when several workers take jobs at once', async () => {
    await testDatabase.db.transaction().execute(async (trx) => {
      for (let index = 0; index < 20; index++) await enqueue(trx, testJob, { label: `parallel-${index}` })
    })

    await Promise.all(Array.from({ length: 4 }, () => runJobs(context(), { lane: 'urgent', limit: 10 })))

    const parallel = ran.filter((label) => label.startsWith('parallel-'))
    expect(parallel).toHaveLength(20)
    expect(new Set(parallel).size).toBe(20)
  })

  it('should not let a second worker take a job that waits behind a slow one', async () => {
    await testDatabase.db.transaction().execute(async (trx) => {
      await enqueue(trx, slowJob, { label: 'slow' }, { dueAt: new Date(Date.now() - 2000) })
      await enqueue(trx, shortLeaseJob, { label: 'behind' }, { dueAt: new Date(Date.now() - 1000) })
    })

    const first = runJobs(context(), { lane: 'urgent', limit: 10 })
    // Past the short lease, while the first worker is still on the slow job
    await new Promise((resolve) => setTimeout(resolve, 200))
    await runJobs(context(), { lane: 'urgent', limit: 10 })
    await first

    expect(ran.filter((label) => label === 'behind' || label === 'slow').toSorted()).toEqual(['behind', 'slow'])
  })

  it('should keep the lanes apart', async () => {
    await testDatabase.db.transaction().execute((trx) => enqueue(trx, bulkJob, { label: 'bulk' }))

    await runJobs(context(), { lane: 'urgent', limit: 10 })
    expect(ran).not.toContain('bulk')

    await runJobs(context(), { lane: 'bulk', limit: 10 })
    expect(ran).toContain('bulk')
  })

  it('should refuse a payload that does not match the kind', async () => {
    await expect(
      testDatabase.db
        .transaction()
        .execute((trx) => enqueue(trx, testJob, { label: 1 } as unknown as { label: string })),
    ).rejects.toThrow()
  })
})

describe('recurring jobs', () => {
  it('should add one row per recurring kind, and move it on after each run', async () => {
    await ensureRecurringJobs(testDatabase.db)
    await ensureRecurringJobs(testDatabase.db)

    const rows = await testDatabase.db.selectFrom('app.job').selectAll().where('kind', '=', 'clean_up').execute()
    expect(rows).toHaveLength(1)

    await runJobs(context(), { lane: 'bulk', limit: 10 })

    const after = await testDatabase.db.selectFrom('app.job').selectAll().where('kind', '=', 'clean_up').execute()
    expect(after).toHaveLength(1)
    expect(after[0]?.due_at.getTime()).toBeGreaterThan(Date.now() + 30 * 60 * 1000)
  })
})
