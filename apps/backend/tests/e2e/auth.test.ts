import { describe, expect, it } from 'vitest'

import { SIGN_IN_CODE_REQUESTS_PER_IP } from '../../src/limits.ts'
import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()
// One more than an address may ask for in 15 minutes
const OVER_IP_LIMIT = SIGN_IN_CODE_REQUESTS_PER_IP.limit + 1

describe('signing in', () => {
  it('should sign in with an emailed code and read the account', async () => {
    const { request, mailer } = createTestApp(testDatabase)

    const codeResponse = await request('POST', '/auth/sign-in-code', { body: { email: 'jane@example.com' } })
    expect(codeResponse.status).toBe(204)

    const code = mailer.findLastTo('jane@example.com')?.text.slice(-6)
    const signInResponse = await request('POST', '/auth/sign-in', { body: { email: 'jane@example.com', code } })
    expect(signInResponse.status).toBe(200)
    const { token } = (await signInResponse.json()) as { token: string }

    const meResponse = await request('GET', '/me', { token })
    expect(meResponse.status).toBe(200)
    expect(await meResponse.json()).toMatchObject({ user: { email: 'jane@example.com' } })
  })

  it('should refuse a code that is not six digits', async () => {
    const { request } = createTestApp(testDatabase)
    await request('POST', '/auth/sign-in-code', { body: { email: 'wrong@example.com' } })

    const response = await request('POST', '/auth/sign-in', { body: { email: 'wrong@example.com', code: 'abc' } })

    expect(response.status).toBe(422)
  })

  it('should answer 400 with a code the app can show when the code is wrong', async () => {
    const { request, mailer } = createTestApp(testDatabase)
    await request('POST', '/auth/sign-in-code', { body: { email: 'mistyped@example.com' } })
    const code = mailer.findLastTo('mistyped@example.com')?.text.slice(-6)
    const wrongCode = code === '111111' ? '222222' : '111111'

    const response = await request('POST', '/auth/sign-in', {
      body: { email: 'mistyped@example.com', code: wrongCode },
    })

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: { code: 'invalid_sign_in_code' } })
  })

  it('should refuse an email address longer than 254 characters', async () => {
    const { request } = createTestApp(testDatabase)

    const response = await request('POST', '/auth/sign-in-code', { body: { email: `${'a'.repeat(250)}@example.com` } })

    expect(response.status).toBe(422)
  })

  it('should refuse a body over 1 MB before reading it', async () => {
    const { request } = createTestApp(testDatabase)

    const response = await request('POST', '/auth/sign-in-code', { body: { email: 'a'.repeat(2 * 1024 * 1024) } })

    expect(response.status).toBe(413)
    expect(await response.json()).toMatchObject({ error: { code: 'request_too_large' } })
  })

  it('should refuse an invalid email address', async () => {
    const { request } = createTestApp(testDatabase)

    const response = await request('POST', '/auth/sign-in-code', { body: { email: 'not-an-email' } })

    expect(response.status).toBe(422)
  })

  it('should limit requests for codes from one address', async () => {
    const { request } = createTestApp(testDatabase, { settings: { TRUSTED_PROXY_COUNT: '1' } })
    const headers = { 'X-Forwarded-For': '203.0.113.9' }

    const statuses: number[] = []
    for (let index = 0; index < OVER_IP_LIMIT; index++) {
      const response = await request('POST', '/auth/sign-in-code', {
        body: { email: `ip${index}@example.com` },
        headers,
      })
      statuses.push(response.status)
    }

    expect(statuses.slice(0, -1).every((status) => status === 204)).toBe(true)
    expect(statuses.at(-1)).toBe(429)
  })
})

describe('client addresses', () => {
  it('should read the entry the trusted proxy added, ignoring what the client put before it', async () => {
    const { request } = createTestApp(testDatabase, { settings: { TRUSTED_PROXY_COUNT: '1' } })
    await testDatabase.db.deleteFrom('app.rate_limit').execute()

    const statuses: number[] = []
    for (let index = 0; index < OVER_IP_LIMIT; index++) {
      const response = await request('POST', '/auth/sign-in-code', {
        body: { email: `chain${index}@example.com` },
        headers: { 'X-Forwarded-For': `10.0.0.${index}, 203.0.113.50` },
      })
      statuses.push(response.status)
    }

    expect(statuses.at(-1)).toBe(429)
    await testDatabase.db.deleteFrom('app.rate_limit').execute()
  })

  it('should ignore X-Forwarded-For unless the proxy is trusted, so a client cannot dodge the limit', async () => {
    const { request } = createTestApp(testDatabase, { settings: { TRUSTED_PROXY_COUNT: '0' } })
    await testDatabase.db.deleteFrom('app.rate_limit').execute()

    const statuses: number[] = []
    for (let index = 0; index < OVER_IP_LIMIT; index++) {
      const response = await request('POST', '/auth/sign-in-code', {
        body: { email: `forged${index}@example.com` },
        headers: { 'X-Forwarded-For': `198.51.100.${index}` },
      })
      statuses.push(response.status)
    }

    expect(statuses.at(-1)).toBe(429)
    await testDatabase.db.deleteFrom('app.rate_limit').execute()
  })
})

describe('sessions', () => {
  it('should refuse a request with no token', async () => {
    const { request } = createTestApp(testDatabase)

    const response = await request('GET', '/me')

    expect(response.status).toBe(401)
  })

  it('should refuse a token that does not exist', async () => {
    const { request } = createTestApp(testDatabase)

    const response = await request('GET', '/me', { token: 'made-up' })

    expect(response.status).toBe(401)
  })

  it('should refuse the token after signing out', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('signout@example.com')

    const signOutResponse = await request('POST', '/auth/sign-out', { token })
    expect(signOutResponse.status).toBe(204)

    const response = await request('GET', '/me', { token })
    expect(response.status).toBe(401)
  })

  it('should keep other sessions of the same account after signing out of one', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const phoneToken = await signIn('two-devices@example.com')
    const tabletToken = await signIn('two-devices@example.com')

    await request('POST', '/auth/sign-out', { token: phoneToken })

    expect((await request('GET', '/me', { token: tabletToken })).status).toBe(200)
  })
})
