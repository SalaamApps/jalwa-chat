import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('choosing a password in place of a sign-in slip’s, over HTTP', () => {
  it('should refuse everything but choosing one until it is chosen', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('slip-owner@example.com')
    const { workspace } = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'slip-school', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { workspace: { id: string } }
    const { slip } = (await (
      await request('POST', `/workspaces/${workspace.id}/managed-accounts`, {
        token: ownerToken,
        body: { name: 'Ali Khan', username: 'ali' },
      })
    ).json()) as { slip: { organisation: string; username: string; password: string } }
    const { token } = (await (await request('POST', '/auth/sign-in-with-password', { body: slip })).json()) as {
      token: string
    }

    const refused = await request('GET', '/me/invites', { token })
    expect(refused.status).toBe(403)
    expect(await refused.json()).toMatchObject({ error: { code: 'password_change_needed' } })
    expect((await request('GET', '/me', { token })).status).toBe(200)

    expect((await request('PUT', '/me/password', { token, body: { password: 'blue-kite-42' } })).status).toBe(204)
    expect((await request('GET', '/me/invites', { token })).status).toBe(200)
  })
})
