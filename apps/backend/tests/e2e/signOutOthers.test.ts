import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('signing out other devices', () => {
  it('should end every other session of the account and keep this one', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const phone = await signIn('others@example.com')
    const tablet = await signIn('others@example.com')
    const someoneElse = await signIn('someone-else@example.com')

    const response = await request('POST', '/auth/sign-out-others', { token: phone })

    expect(response.status).toBe(204)
    expect((await request('GET', '/me', { token: phone })).status).toBe(200)
    expect((await request('GET', '/me', { token: tablet })).status).toBe(401)
    expect((await request('GET', '/me', { token: someoneElse })).status).toBe(200)
  })
})
