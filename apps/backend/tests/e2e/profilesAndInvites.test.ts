import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const readProfile = (email: string) =>
  testDatabase.db.selectFrom('sync.user_profile').selectAll().where('email', '=', email).executeTakeFirst()

const readPendingInvites = (userId: string) =>
  testDatabase.db
    .selectFrom('sync.pending_invite')
    .select(['id', 'workspace_name'])
    .where('user_id', '=', userId)
    .execute()

describe('the person own profile and invites', () => {
  it('should project a profile on sign-in, and invites until they are accepted or withdrawn', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('owner@example.com')
    const { workspace } = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'invites-school', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { workspace: { id: string } }
    const guestToken = await signIn('guest@example.com')
    const profile = await readProfile('guest@example.com')
    expect(profile).toBeDefined()

    const first = (await (
      await request('POST', `/workspaces/${workspace.id}/invites`, {
        token: ownerToken,
        body: { email: 'guest@example.com' },
      })
    ).json()) as { invite: { id: string } }
    expect(await readPendingInvites(profile?.user_id ?? '')).toEqual([{ id: first.invite.id, workspace_name: 'Main' }])

    expect((await request('DELETE', `/invites/${first.invite.id}`, { token: ownerToken })).status).toBe(204)
    expect(await readPendingInvites(profile?.user_id ?? '')).toEqual([])

    const second = (await (
      await request('POST', `/workspaces/${workspace.id}/invites`, {
        token: ownerToken,
        body: { email: 'guest@example.com' },
      })
    ).json()) as { invite: { id: string } }
    expect((await request('POST', `/invites/${second.invite.id}/accept`, { token: guestToken })).status).toBe(200)
    expect(await readPendingInvites(profile?.user_id ?? '')).toEqual([])
  })

  it('should give someone invited before they had an account their invites on first sign-in', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('owner2@example.com')
    const { workspace } = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'early-invites', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { workspace: { id: string } }
    await request('POST', `/workspaces/${workspace.id}/invites`, {
      token: ownerToken,
      body: { email: 'new@example.com' },
    })

    await signIn('new@example.com')

    const profile = await readProfile('new@example.com')
    expect(await readPendingInvites(profile?.user_id ?? '')).toHaveLength(1)
  })

  it('should remove the profile and invites with the account', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('leaving@example.com')
    const profile = await readProfile('leaving@example.com')

    expect((await request('DELETE', '/me', { token })).status).toBe(204)

    const rows = await testDatabase.db
      .selectFrom('sync.user_profile')
      .select('id')
      .where('id', '=', profile?.id ?? '')
      .execute()
    expect(rows).toEqual([])
  })
})
