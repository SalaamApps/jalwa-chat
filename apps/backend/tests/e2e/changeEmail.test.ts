import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('changing an email address over HTTP', () => {
  it('should move the account once a code proves the new address, and tell the old one', async () => {
    const { request, signIn, mailer, runDueJobs } = createTestApp(testDatabase)
    const token = await signIn('old-address@example.com')

    await request('POST', '/me/email/code', { token, body: { email: 'New-Address@example.com' } })
    const code = mailer.findLastTo('new-address@example.com')?.text.slice(-6) ?? ''
    const wrong = await request('PUT', '/me/email', {
      token,
      body: { email: 'new-address@example.com', code: code === '000000' ? '111111' : '000000' },
    })
    const changed = await request('PUT', '/me/email', { token, body: { email: 'new-address@example.com', code } })
    await runDueJobs()

    expect(wrong.status).toBe(400)
    expect(changed.status).toBe(200)
    expect(((await (await request('GET', '/me', { token })).json()) as { user: { email: string } }).user.email).toBe(
      'new-address@example.com',
    )
    expect(mailer.findLastTo('old-address@example.com')?.subject).toBe('Your Jalwa email address was changed')
  })

  it('should send no code for a managed account, which signs in without an email', async () => {
    const { request, signIn, mailer } = createTestApp(testDatabase)
    const token = await signIn('managed-to-be@example.com')
    await testDatabase.db
      .updateTable('app.user')
      .set({ email: null })
      .where('email', '=', 'managed-to-be@example.com')
      .execute()

    const response = await request('POST', '/me/email/code', { token, body: { email: 'anyone@example.com' } })

    expect(response.status).toBe(403)
    expect(mailer.findLastTo('anyone@example.com')).toBeUndefined()
  })

  it('should refuse an address another account has', async () => {
    const { request, signIn, mailer } = createTestApp(testDatabase)
    const token = await signIn('mover@example.com')
    await signIn('taken@example.com')

    await request('POST', '/me/email/code', { token, body: { email: 'taken@example.com' } })
    const code = mailer.findLastTo('taken@example.com')?.text.slice(-6) ?? ''
    const response = await request('PUT', '/me/email', { token, body: { email: 'taken@example.com', code } })

    expect(response.status).toBe(409)
  })
})
