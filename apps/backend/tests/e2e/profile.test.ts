import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('changing a profile over HTTP', () => {
  it('should set the name the account goes by', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('profile@example.com')

    const response = await request('PUT', '/me/profile', { token, body: { name: 'Sam Lee', title: 'Coach' } })
    const me = (await (await request('GET', '/me', { token })).json()) as { user: { name: string; title: string } }

    expect(response.status).toBe(204)
    expect(me.user).toMatchObject({ name: 'Sam Lee', title: 'Coach' })
  })

  it('should refuse an empty name', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('blank-name@example.com')

    const response = await request('PUT', '/me/profile', { token, body: { name: '  ' } })

    expect(response.status).toBe(422)
  })
})
