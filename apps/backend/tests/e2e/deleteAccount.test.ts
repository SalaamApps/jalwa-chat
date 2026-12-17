import { describe, expect, it } from 'vitest'

import deleteDueAccountsJob from '../../src/jobs/kinds/deleteDueAccountsJob.ts'
import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const codeIn = (text = '') => /\b(\d{6})\b/.exec(text)?.[1] ?? ''

const userOf = (email: string) =>
  testDatabase.db.selectFrom('app.user').selectAll().where('email', '=', email).executeTakeFirstOrThrow()

describe('deleting an account over HTTP', () => {
  it('should need a code from their own email, sign them out, and delete the account 30 days later', async () => {
    const { request, signIn, mailer, runDueJobs } = createTestApp(testDatabase)
    const token = await signIn('leaving@example.com')
    const { id: userId } = await userOf('leaving@example.com')

    expect((await request('POST', '/me/deletion/code', { token })).status).toBe(204)
    const code = codeIn(mailer.findLastTo('leaving@example.com')?.text)
    const wrong = await request('POST', '/me/deletion', {
      token,
      body: { code: code === '000000' ? '111111' : '000000' },
    })
    const scheduled = await request('POST', '/me/deletion', { token, body: { code } })
    await runDueJobs()

    expect(wrong.status).toBe(400)
    expect(scheduled.status).toBe(200)
    const { deletionDueAt } = (await scheduled.json()) as { deletionDueAt: string }
    expect(Date.parse(deletionDueAt) - Date.now()).toBeGreaterThan(29 * 24 * 60 * 60 * 1000)
    expect((await request('GET', '/me', { token })).status).toBe(401)
    expect(mailer.findLastTo('leaving@example.com')?.subject).toBe('Your Jalwa account will be deleted')

    // Not before the day
    await deleteDueAccountsJob.run({ db: testDatabase.db } as never, {})
    expect((await userOf('leaving@example.com')).deleted_at).toBeNull()

    await testDatabase.db
      .updateTable('app.user')
      .set({ deletion_due_at: new Date(Date.now() - 1000) })
      .where('id', '=', userId)
      .execute()
    await deleteDueAccountsJob.run({ db: testDatabase.db } as never, {})

    const deleted = await testDatabase.db
      .selectFrom('app.user')
      .select(['email', 'deleted_at'])
      .where('id', '=', userId)
      .executeTakeFirstOrThrow()
    expect(deleted.email).toBeNull()
    expect(deleted.deleted_at).toBeInstanceOf(Date)
    const profiles = await testDatabase.db
      .selectFrom('sync.user_profile')
      .select('id')
      .where('id', '=', userId)
      .execute()
    expect(profiles).toEqual([])
  })

  it('should keep the account when they sign in again and choose to', async () => {
    const { request, signIn, mailer } = createTestApp(testDatabase)
    const token = await signIn('changed-mind@example.com')
    await request('POST', '/me/deletion/code', { token })
    await request('POST', '/me/deletion', {
      token,
      body: { code: codeIn(mailer.findLastTo('changed-mind@example.com')?.text) },
    })

    const again = await signIn('changed-mind@example.com')
    const me = (await (await request('GET', '/me', { token: again })).json()) as {
      user: { deletionDueAt: string | null }
    }
    expect(me.user.deletionDueAt).not.toBeNull()

    expect((await request('DELETE', '/me/deletion', { token: again })).status).toBe(204)

    expect((await userOf('changed-mind@example.com')).deletion_due_at).toBeNull()
    await deleteDueAccountsJob.run({ db: testDatabase.db } as never, {})
    expect((await userOf('changed-mind@example.com')).deleted_at).toBeNull()
  })

  it('should refuse the last owner of an organisation before anything is scheduled', async () => {
    const { request, signIn, mailer } = createTestApp(testDatabase)
    const token = await signIn('only-owner@example.com')
    await request('POST', '/organisations', {
      token,
      body: { name: 'School', handle: 'only-owner', workspace: { name: 'Main', timeZone: 'UTC' } },
    })
    await request('POST', '/me/deletion/code', { token })

    const response = await request('POST', '/me/deletion', {
      token,
      body: { code: codeIn(mailer.findLastTo('only-owner@example.com')?.text) },
    })

    expect(response.status).toBe(409)
    expect((await userOf('only-owner@example.com')).deletion_due_at).toBeNull()
    expect((await request('GET', '/me', { token })).status).toBe(200)
  })
})
