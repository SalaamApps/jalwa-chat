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

  it('should tell a linked managed account its username and who it is linked to', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('linking-admin@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'linked-school', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { workspace: { id: string } }
    const owner = (await (await request('GET', '/me', { token: ownerToken })).json()) as { user: { id: string } }
    const { userId, slip } = (await (
      await request('POST', `/workspaces/${created.workspace.id}/managed-accounts`, {
        token: ownerToken,
        body: { name: 'Ali Khan', username: 'ali' },
      })
    ).json()) as { userId: string; slip: Slip }
    const linkResponse = await request('POST', `/workspaces/${created.workspace.id}/links`, {
      token: ownerToken,
      body: { linkedUserId: userId, mainUserId: owner.user.id },
    })
    const { token } = (await (
      await request('POST', '/auth/sign-in-with-password', {
        body: { organisation: 'linked-school', username: slip.username, password: slip.password },
      })
    ).json()) as { token: string }

    const me = await (await request('GET', '/me', { token })).json()

    expect(linkResponse.status).toBe(204)
    expect(me).toMatchObject({
      organisations: [{ handle: 'linked-school', username: 'ali' }],
      workspaces: [{ id: created.workspace.id, linked_to_user_id: owner.user.id }],
    })
  })

  it('should let an admin give the account an email, which it then signs in with', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('email-admin@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'email-school', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { organisation: { id: string }; workspace: { id: string } }
    const { userId } = (await (
      await request('POST', `/workspaces/${created.workspace.id}/managed-accounts`, {
        token: ownerToken,
        body: { name: 'Ali Khan', username: 'ali' },
      })
    ).json()) as { userId: string }

    const badResponse = await request('PUT', `/organisations/${created.organisation.id}/members/${userId}/email`, {
      token: ownerToken,
      body: { email: 'not an address' },
    })
    const response = await request('PUT', `/organisations/${created.organisation.id}/members/${userId}/email`, {
      token: ownerToken,
      body: { email: 'ali.khan@example.com' },
    })
    const token = await signIn('ali.khan@example.com')
    const me = (await (await request('GET', '/me', { token })).json()) as { user: { id: string } }

    expect(badResponse.status).toBe(422)
    expect(response.status).toBe(204)
    expect(me.user.id).toBe(userId)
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

  it('should let an admin rename the account, and refuse the account renaming itself', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('admin3@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'managed-school-3', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { organisation: { id: string }; workspace: { id: string } }
    const { userId, slip } = (await (
      await request('POST', `/workspaces/${created.workspace.id}/managed-accounts`, {
        token: ownerToken,
        body: { name: 'Ali Khan', username: 'ali' },
      })
    ).json()) as { userId: string; slip: Slip }
    const { token } = (await (
      await request('POST', '/auth/sign-in-with-password', {
        body: { organisation: slip.organisation, username: slip.username, password: slip.password },
      })
    ).json()) as { token: string }

    // A slip's password is replaced before anything else
    await request('PUT', '/me/password', { token, body: { password: 'blue-kite-42' } })
    const ownResponse = await request('PUT', '/me/profile', { token, body: { name: 'Not Ali' } })
    const adminResponse = await request('PUT', `/organisations/${created.organisation.id}/members/${userId}/profile`, {
      token: ownerToken,
      body: { name: 'Ali Raza' },
    })
    const me = (await (await request('GET', '/me', { token })).json()) as { user: { name: string } }

    expect(ownResponse.status).toBe(403)
    expect(await ownResponse.json()).toMatchObject({ error: { code: 'managed_account' } })
    expect(adminResponse.status).toBe(204)
    expect(me.user.name).toBe('Ali Raza')
  })
})
