import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import addTestMemberOverHttp from '../harness/factories/addTestMemberOverHttp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('admin screens over HTTP', () => {
  it('should list people, pending invites and why each person is in a room, to admins only', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('screens-owner@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'screens-school', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { organisation: { id: string }; workspace: { id: string } }
    const jane = await addTestMemberOverHttp({
      signIn,
      testDatabase,
      organisationId: created.organisation.id,
      workspaceId: created.workspace.id,
    })
    await request('POST', `/workspaces/${created.workspace.id}/invites`, {
      token: ownerToken,
      body: { email: 'pending@example.com' },
    })
    const room = (
      (await (
        await request('POST', `/workspaces/${created.workspace.id}/rooms`, {
          token: ownerToken,
          body: { name: 'Everyone', audience: 'workspace' },
        })
      ).json()) as { room: { id: string } }
    ).room

    const members = (await (
      await request('GET', `/workspaces/${created.workspace.id}/members`, { token: ownerToken })
    ).json()) as {
      members: { id: string; role: string; organisation_role: string }[]
    }
    expect(members.members).toHaveLength(2)
    expect(members.members).toContainEqual(expect.objectContaining({ id: jane.userId, role: 'member' }))

    const invites = (await (
      await request('GET', `/workspaces/${created.workspace.id}/invites`, { token: ownerToken })
    ).json()) as {
      invites: { email: string }[]
    }
    expect(invites.invites.map((invite) => invite.email)).toEqual(['pending@example.com'])

    const sources = (await (
      await request('GET', `/rooms/${room.id}/member-sources`, { token: ownerToken })
    ).json()) as {
      sources: { user_id: string; source: string }[]
    }
    expect(sources.sources).toContainEqual(expect.objectContaining({ user_id: jane.userId, source: 'workspace' }))

    for (const path of [
      `/workspaces/${created.workspace.id}/members`,
      `/workspaces/${created.workspace.id}/invites`,
      `/rooms/${room.id}/member-sources`,
    ]) {
      expect((await request('GET', path, { token: jane.token })).status).toBe(403)
    }
  })

  it('should set the archive retention for owners, and list the archive for admins only', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('archive-owner@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'archive-school', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { organisation: { id: string }; workspace: { id: string } }
    const jane = await addTestMemberOverHttp({
      signIn,
      testDatabase,
      organisationId: created.organisation.id,
      workspaceId: created.workspace.id,
    })

    const retention = await request('PATCH', `/organisations/${created.organisation.id}`, {
      token: ownerToken,
      body: { archiveRetentionDays: 90 },
    })
    const tooShort = await request('PATCH', `/organisations/${created.organisation.id}`, {
      token: ownerToken,
      body: { archiveRetentionDays: 7 },
    })
    const ownerArchive = await request('GET', `/workspaces/${created.workspace.id}/archive`, { token: ownerToken })
    const janeArchive = await request('GET', `/workspaces/${created.workspace.id}/archive`, { token: jane.token })

    expect(await retention.json()).toMatchObject({ organisation: { archiveRetentionDays: 90 } })
    expect(tooShort.status).toBe(422)
    expect(await ownerArchive.json()).toEqual({ entries: [] })
    expect(janeArchive.status).toBe(403)
  })

  it('should show whether each member will get messages', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('health-owner@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'health-school', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { organisation: { id: string }; workspace: { id: string } }
    const add = () =>
      addTestMemberOverHttp({
        signIn,
        testDatabase,
        organisationId: created.organisation.id,
        workspaceId: created.workspace.id,
      })
    const jane = await add()
    const sam = await add()
    const device = {
      installId: crypto.randomUUID(),
      platform: 'android',
      appVersion: '1.0.0',
      timeZone: 'UTC',
      notificationsAllowed: true,
    }
    await request('PUT', `/devices/${crypto.randomUUID()}`, {
      token: jane.token,
      body: { ...device, pushToken: 'jane-token', firstSyncMs: 4200, databaseBytes: 31_000_000 },
    })
    await request('PUT', `/devices/${crypto.randomUUID()}`, {
      token: sam.token,
      body: { ...device, notificationsAllowed: false, pushToken: null },
    })

    const { members } = (await (
      await request('GET', `/workspaces/${created.workspace.id}/members`, { token: ownerToken })
    ).json()) as { members: { id: string; health: { status: string; appVersions: string[] } }[] }

    const statusOf = (userId: string) => members.find((member) => member.id === userId)?.health
    expect(statusOf(jane.userId)).toMatchObject({
      status: 'ok',
      appVersions: ['1.0.0'],
      firstSyncMs: 4200,
      databaseBytes: 31_000_000,
    })
    expect(statusOf(sam.userId)?.status).toBe('notifications_off')
    expect(members.filter((member) => member.health.status === 'no_app')).toHaveLength(1)
  })

  it('should list the phones someone is signed in on, with the newest version of each platform, to admins only', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('devices-owner@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'devices-school', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { organisation: { id: string }; workspace: { id: string } }
    const add = () =>
      addTestMemberOverHttp({
        signIn,
        testDatabase,
        organisationId: created.organisation.id,
        workspaceId: created.workspace.id,
      })
    const jane = await add()
    const sam = await add()
    const device = { platform: 'ios', timeZone: 'UTC', notificationsAllowed: true, pushToken: null }
    const janeDeviceId = crypto.randomUUID()
    await request('PUT', `/devices/${janeDeviceId}`, {
      token: jane.token,
      body: { ...device, installId: crypto.randomUUID(), appVersion: '1.9.0' },
    })
    await request('POST', `/devices/${janeDeviceId}/problems`, {
      token: jane.token,
      body: {
        problems: [
          { kind: 'sync', message: 'Unauthorized', appVersion: '1.9.0', occurredAt: new Date().toISOString() },
          // Too long ago to say anything about now
          {
            kind: 'crash',
            message: 'Old crash',
            appVersion: '1.9.0',
            occurredAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString(),
          },
        ],
      },
    })
    await request('PUT', `/devices/${crypto.randomUUID()}`, {
      token: sam.token,
      body: { ...device, installId: crypto.randomUUID(), appVersion: '1.10.0' },
    })
    const devicesPath = `/workspaces/${created.workspace.id}/members/${jane.userId}/devices`

    const response = await request('GET', devicesPath, { token: ownerToken })

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      devices: [
        {
          platform: 'ios',
          app_version: '1.9.0',
          notifications_allowed: true,
          has_push_token: false,
          problems: [{ kind: 'sync', message: 'Unauthorized', app_version: '1.9.0' }],
        },
      ],
      newestVersions: { ios: '1.10.0' },
    })
    expect((await request('GET', devicesPath, { token: sam.token })).status).toBe(403)
    const strangerPath = `/workspaces/${created.workspace.id}/members/${crypto.randomUUID()}/devices`
    expect((await request('GET', strangerPath, { token: ownerToken })).status).toBe(404)
  })

  it('should read the workspace settings, its rooms with their members, and the activity log, to admins only', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('rooms-owner@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: { name: 'School', handle: 'rooms-school', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { organisation: { id: string }; workspace: { id: string } }
    const workspacePath = `/workspaces/${created.workspace.id}`
    const jane = await addTestMemberOverHttp({
      signIn,
      testDatabase,
      organisationId: created.organisation.id,
      workspaceId: created.workspace.id,
    })
    await request('POST', `${workspacePath}/rooms`, {
      token: ownerToken,
      body: { name: 'Everyone', audience: 'workspace', postPermission: 'admins' },
    })
    await request('POST', `${workspacePath}/support`, { token: jane.token })
    const settings = (await (await request('GET', workspacePath, { token: ownerToken })).json()) as {
      workspace: { time_zone: string; quiet_hours_start: string | null; admins_hold_all: boolean }
    }
    expect(settings.workspace).toMatchObject({ time_zone: 'UTC', quiet_hours_start: '22:00', admins_hold_all: true })

    for (const path of [
      workspacePath,
      `${workspacePath}/rooms`,
      `${workspacePath}/activity`,
      `${workspacePath}/imports`,
    ]) {
      expect((await request('GET', path, { token: jane.token })).status).toBe(403)
    }
    await request('PUT', `/organisations/${created.organisation.id}/members/${jane.userId}/suspension`, {
      token: ownerToken,
    })

    const { rooms } = (await (await request('GET', `${workspacePath}/rooms`, { token: ownerToken })).json()) as {
      rooms: { name: string; member_count: number; post_permission: string; label_ids: string[] }[]
    }
    // The support conversation stays in the support inbox, and Jane left the room when she was suspended
    expect(rooms).toEqual([
      expect.objectContaining({ name: 'Everyone', post_permission: 'admins', member_count: 1, label_ids: [] }),
    ])

    const firstPage = (await (await request('GET', `${workspacePath}/activity`, { token: ownerToken })).json()) as {
      events: { id: string; action: string; subject_name: string | null }[]
    }
    const actions = firstPage.events.map((event) => event.action)
    // Newest first, with the organisation-wide suspension of someone in the workspace
    expect(actions[0]).toBe('member.suspend')
    expect(actions).toContain('room.create')
    expect(firstPage.events[0]?.subject_name).toBe(jane.email)

    const nextPage = (await (
      await request('GET', `${workspacePath}/activity?beforeId=${firstPage.events[0]?.id}`, { token: ownerToken })
    ).json()) as { events: { action: string }[] }
    expect(nextPage.events.map((event) => event.action)).toEqual(actions.slice(1))
  })
})
