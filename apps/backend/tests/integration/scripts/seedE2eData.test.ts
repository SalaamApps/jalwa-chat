import { describe, expect, it } from 'vitest'

import resetDatabase from '../../../scripts/seed/resetDatabase.ts'
import seedE2eData, { E2E_PASSWORD } from '../../../scripts/seed/seedE2eData.ts'
import signInWithPassword from '../../../src/domains/accounts/signInWithPassword.ts'
import createTestStorage from '../../harness/createTestStorage.ts'
import setupTestDatabase from '../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('seedE2eData', () => {
  it('should seed again over its own data, with what the end-to-end tests rely on', async () => {
    const { db } = testDatabase
    const storage = createTestStorage()
    await seedE2eData(db, storage)
    await resetDatabase(db)
    await seedE2eData(db, storage)

    const userIdOf = async (email: string) =>
      (await db.selectFrom('app.user').select('id').where('email', '=', email).executeTakeFirstOrThrow()).id
    const roomIdOf = async (name: string) =>
      (await db.selectFrom('app.room').select('id').where('name', '=', name).executeTakeFirstOrThrow()).id
    const [mo, priya, science] = await Promise.all([
      userIdOf('member@jalwa.test'),
      userIdOf('parent@jalwa.test'),
      roomIdOf('7B Science'),
    ])

    // Messages run from three days ago up to the last few hours, so the app shows today as well as earlier days
    const { newest, oldest } = await db
      .selectFrom('sync.message')
      .select((eb) => [eb.fn.max('client_created_at').as('newest'), eb.fn.min('client_created_at').as('oldest')])
      .executeTakeFirstOrThrow()
    expect(Date.now() - new Date(newest).getTime()).toBeLessThan(6 * 60 * 60 * 1000)
    expect(Date.now() - new Date(oldest).getTime()).toBeGreaterThan(2 * 24 * 60 * 60 * 1000)

    // A managed account signs in with the known password
    await expect(
      signInWithPassword(db, { handle: 'greenfield', username: 'ali', password: E2E_PASSWORD }),
    ).resolves.toBeDefined()

    // Mo has unread messages in 7B Science, one of them mentioning Mo
    const room = await db.selectFrom('app.room').select('last_seq').where('id', '=', science).executeTakeFirstOrThrow()
    const cursor = await db
      .selectFrom('sync.read_cursor')
      .select('read_seq')
      .where('user_id', '=', mo)
      .where('room_id', '=', science)
      .executeTakeFirstOrThrow()
    expect(cursor.read_seq).toBeLessThan(room.last_seq)

    // The hand-in task: Ali handed in and was approved, Sam was sent back, and Priya reads her children's threads
    const reviews = await db
      .selectFrom('sync.todo_review')
      .innerJoin('sync.organisation_member', 'sync.organisation_member.user_id', 'sync.todo_review.thread_user_id')
      .select(['sync.organisation_member.username', 'sync.todo_review.verdict'])
      .orderBy('sync.organisation_member.username')
      .execute()
    expect(reviews).toEqual([
      { username: 'ali', verdict: 'approved' },
      { username: 'sam', verdict: 'returned' },
    ])
    const priyaThreads = await db
      .selectFrom('sync.thread_reader')
      .select('thread_user_id')
      .where('user_id', '=', priya)
      .execute()
    expect(priyaThreads.length).toBeGreaterThanOrEqual(3)
  })
})
