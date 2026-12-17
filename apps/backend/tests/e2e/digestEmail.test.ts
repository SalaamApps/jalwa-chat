import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const signInManaged = async (app: ReturnType<typeof createTestApp>, email: string) => {
  const token = await app.signIn(email)
  await testDatabase.db.updateTable('app.user').set({ email: null }).where('email', '=', email).execute()
  return token
}

const digestEmailOf = async (app: ReturnType<typeof createTestApp>, token: string) =>
  ((await (await app.request('GET', '/me', { token })).json()) as { user: { digest_email: string | null } }).user
    .digest_email

describe('a managed account adding an email for the digest over HTTP', () => {
  it('should take the address once a code proves it, and drop it when asked', async () => {
    const app = createTestApp(testDatabase)
    const token = await signInManaged(app, 'pupil-to-be@example.com')

    await app.request('POST', '/me/digest-email/code', { token, body: { email: 'Parent@example.com' } })
    const code = app.mailer.findLastTo('parent@example.com')?.text.slice(-6) ?? ''
    const wrong = await app.request('PUT', '/me/digest-email', {
      token,
      body: { email: 'parent@example.com', code: code === '000000' ? '111111' : '000000' },
    })
    const added = await app.request('PUT', '/me/digest-email', { token, body: { email: 'parent@example.com', code } })

    expect(wrong.status).toBe(400)
    expect(added.status).toBe(200)
    expect(await digestEmailOf(app, token)).toBe('parent@example.com')
    // Only for the digest: the account still has no email to sign in with
    const user = await testDatabase.db
      .selectFrom('app.user')
      .select('email')
      .where('digest_email', '=', 'parent@example.com')
      .executeTakeFirstOrThrow()
    expect(user.email).toBeNull()

    expect((await app.request('DELETE', '/me/digest-email', { token })).status).toBe(204)
    expect(await digestEmailOf(app, token)).toBeNull()
  })

  it('should send no code for an account with its own email, which gets the digest already', async () => {
    const app = createTestApp(testDatabase)
    const token = await app.signIn('has-email@example.com')

    const response = await app.request('POST', '/me/digest-email/code', { token, body: { email: 'other@example.com' } })

    expect(response.status).toBe(409)
    expect(app.mailer.findLastTo('other@example.com')).toBeUndefined()
  })

  it('should not take a code sent to sign in', async () => {
    const app = createTestApp(testDatabase)
    const token = await signInManaged(app, 'pupil-two@example.com')
    await app.request('POST', '/auth/sign-in-code', { body: { email: 'someone@example.com' } })
    const code = app.mailer.findLastTo('someone@example.com')?.text.slice(-6) ?? ''

    const response = await app.request('PUT', '/me/digest-email', {
      token,
      body: { email: 'someone@example.com', code },
    })

    expect(response.status).toBe(400)
  })

  it('should not let a code sent for the digest sign anyone in', async () => {
    const app = createTestApp(testDatabase)
    const token = await signInManaged(app, 'pupil-three@example.com')
    await app.request('POST', '/me/digest-email/code', { token, body: { email: 'parent-three@example.com' } })
    const code = app.mailer.findLastTo('parent-three@example.com')?.text.slice(-6) ?? ''

    const response = await app.request('POST', '/auth/sign-in', { body: { email: 'parent-three@example.com', code } })

    expect(response.status).toBe(400)
  })

  it('should count guesses against the account, leaving the address free to sign in', async () => {
    const app = createTestApp(testDatabase)
    const token = await signInManaged(app, 'pupil-four@example.com')
    await app.request('POST', '/me/digest-email/code', { token, body: { email: 'parent-four@example.com' } })
    const code = app.mailer.findLastTo('parent-four@example.com')?.text.slice(-6) ?? ''
    const wrongCode = code === '000000' ? '111111' : '000000'

    for (let guess = 0; guess < 10; guess += 1) {
      await app.request('PUT', '/me/digest-email', {
        token,
        body: { email: 'parent-four@example.com', code: wrongCode },
      })
    }
    const limited = await app.request('PUT', '/me/digest-email', {
      token,
      body: { email: 'parent-four@example.com', code },
    })
    await app.request('POST', '/auth/sign-in-code', { body: { email: 'parent-four@example.com' } })
    const signInCode = app.mailer.findLastTo('parent-four@example.com')?.text.slice(-6) ?? ''
    const signIn = await app.request('POST', '/auth/sign-in', {
      body: { email: 'parent-four@example.com', code: signInCode },
    })

    expect(limited.status).toBe(429)
    expect(signIn.status).toBe(200)
  })
})
