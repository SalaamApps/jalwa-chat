import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

type Slip = { organisation: string; username: string; password: string }

describe('managed accounts over HTTP', () => {
  it('should create an account, sign it in with its slip and reach /me', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('admin@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'managed-school', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { workspace: { id: string } }

    const createResponse = await request('POST', `/workspaces/${created.workspace.id}/managed-accounts`, {
      token: ownerToken,
      body: { name: 'Ali Khan', username: 'ali' },
    })
    expect(createResponse.status).toBe(201)
    const { slip } = (await createResponse.json()) as { slip: Slip }

    const signInResponse = await request('POST', '/auth/sign-in-with-password', {
      body: { organisation: 'Managed-School', username: slip.username, password: slip.password },
    })
    expect(signInResponse.status).toBe(200)
    const { token } = (await signInResponse.json()) as { token: string }

    const me = (await (await request('GET', '/me', { token })).json()) as { user: { name: string; email: null } }
    expect(me.user).toMatchObject({ name: 'Ali Khan', email: null })
  })

  it('should answer 401 to a wrong password', async () => {
    const { request } = createTestApp(testDatabase)

    const response = await request('POST', '/auth/sign-in-with-password', {
      body: { organisation: 'managed-school', username: 'ali', password: 'wrong' },
    })

    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ error: { code: 'invalid_credentials' } })
  })

  it('should answer 422 to a username with spaces', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('admin2@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'managed-school-2', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { workspace: { id: string } }

    const response = await request('POST', `/workspaces/${created.workspace.id}/managed-accounts`, {
      token: ownerToken,
      body: { name: 'Ali', username: 'ali khan' },
    })

    expect(response.status).toBe(422)
  })
})
