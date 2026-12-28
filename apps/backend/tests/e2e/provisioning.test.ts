import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import createTestUser from '../harness/factories/createTestUser.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const API_KEY = 'provisioning-key-that-is-at-least-32-characters'

type Organisation = {
  id: string
  read_only_at: string | null
  member_count: number
  workspace_count: number
  stored_bytes: number
  owner_emails: string[]
}

describe('the provisioning API', () => {
  it('should not exist when no key is set', async () => {
    const { request } = createTestApp(testDatabase)

    const response = await request('GET', '/provisioning/organisations', {
      headers: { Authorization: `Bearer ${API_KEY}` },
    })

    expect(response.status).toBe(404)
  })

  it('should refuse a wrong key and a signed-in owner session', async () => {
    const { request, signIn } = createTestApp(testDatabase, { settings: { PROVISIONING_API_KEY: API_KEY } })
    const token = await signIn('session-owner@example.com')

    expect(
      (await request('GET', '/provisioning/organisations', { headers: { Authorization: 'Bearer wrong' } })).status,
    ).toBe(401)
    expect((await request('GET', '/provisioning/organisations', { token })).status).toBe(401)
  })

  it('should create an organisation for an email, list it with usage, and make it read-only and writable again', async () => {
    const { request, signIn, runDueJobs, mailer } = createTestApp(testDatabase, {
      settings: { PROVISIONING_API_KEY: API_KEY, SIGNUP: 'closed' },
    })
    const headers = { Authorization: `Bearer ${API_KEY}` }

    const created = await request('POST', '/provisioning/organisations', {
      headers,
      body: {
        name: 'Riverside Academy',
        handle: 'riverside',
        ownerEmail: 'Head@Riverside.example',
        timeZone: 'Europe/London',
      },
    })
    expect(created.status).toBe(201)
    const { organisation } = (await created.json()) as { organisation: { id: string } }
    await runDueJobs()
    expect(mailer.findLastTo('head@riverside.example')?.subject).toBe('Riverside Academy is ready on Jalwa')

    const listed = (await (
      await request('GET', `/provisioning/organisations/${organisation.id}`, { headers })
    ).json()) as {
      organisation: Organisation
    }
    expect(listed.organisation).toMatchObject({
      read_only_at: null,
      member_count: 1,
      workspace_count: 1,
      owner_emails: ['head@riverside.example'],
    })
    expect(listed.organisation.stored_bytes).toBe(0)

    const ownerToken = await signIn('head@riverside.example')
    const me = (await (await request('GET', '/me', { token: ownerToken })).json()) as { workspaces: { id: string }[] }
    const workspaceId = me.workspaces[0]?.id ?? ''

    expect((await request('PUT', `/provisioning/organisations/${organisation.id}/read-only`, { headers })).status).toBe(
      200,
    )
    const refused = await request('POST', `/workspaces/${workspaceId}/rooms`, {
      token: ownerToken,
      body: { name: 'Staff' },
    })
    expect(refused.status).toBe(403)

    expect(
      (await request('DELETE', `/provisioning/organisations/${organisation.id}/read-only`, { headers })).status,
    ).toBe(200)
    const allowed = await request('POST', `/workspaces/${workspaceId}/rooms`, {
      token: ownerToken,
      body: { name: 'Staff' },
    })
    expect(allowed.status).toBe(201)
  })

  it('should give back the organisation made for an external id, with no second email, and list the id', async () => {
    const { request, runDueJobs, mailer } = createTestApp(testDatabase, { settings: { PROVISIONING_API_KEY: API_KEY } })
    const headers = { Authorization: `Bearer ${API_KEY}` }
    const provision = (handle: string) =>
      request('POST', '/provisioning/organisations', {
        headers,
        body: {
          name: 'Harbour Rowing Club',
          handle,
          ownerEmail: 'captain@harbour.example',
          timeZone: 'Europe/London',
          externalId: 'sub_01harbour',
        },
      })

    const first = await provision('harbour')
    // A retry may come with another handle, as the billing service moves on from a taken one
    const again = await provision('harbour-2')

    expect(first.status).toBe(201)
    expect(again.status).toBe(200)
    const made = (await first.json()) as {
      organisation: { id: string }
      workspace: { id: string }
      ownerUserId: string
    }
    const given = (await again.json()) as typeof made
    expect(given.organisation.id).toBe(made.organisation.id)
    expect(given.workspace.id).toBe(made.workspace.id)
    expect(given.ownerUserId).toBe(made.ownerUserId)
    await runDueJobs()
    expect(mailer.sent.filter((email) => email.to === 'captain@harbour.example')).toHaveLength(1)
    const listed = (await (
      await request('GET', `/provisioning/organisations/${made.organisation.id}`, { headers })
    ).json()) as { organisation: { handle: string; external_id: string } }
    expect(listed.organisation).toMatchObject({ handle: 'harbour', external_id: 'sub_01harbour' })
  })
})

describe('provisioning one external id twice at once', () => {
  it('should make one organisation and give it to both', async () => {
    const { request } = createTestApp(testDatabase, { settings: { PROVISIONING_API_KEY: API_KEY } })
    const provision = (handle: string) =>
      request('POST', '/provisioning/organisations', {
        headers: { Authorization: `Bearer ${API_KEY}` },
        body: {
          name: 'Valley Choir',
          handle,
          ownerEmail: 'conductor@valley.example',
          timeZone: 'Europe/London',
          externalId: 'sub_01valley',
        },
      })

    const responses = await Promise.all([provision('valley'), provision('valley-choir')])

    expect(responses.map((response) => response.status).toSorted()).toEqual([200, 201])
    const ids = await Promise.all(
      responses.map(async (response) => ((await response.json()) as { organisation: { id: string } }).organisation.id),
    )
    expect(ids[0]).toBe(ids[1])
  })
})

describe('closed sign-up', () => {
  it('should hide organisation creation while the provisioning API can still create one', async () => {
    const { request, signIn } = createTestApp(testDatabase, {
      settings: { PROVISIONING_API_KEY: API_KEY, SIGNUP: 'closed' },
    })
    await createTestUser(testDatabase.db, { email: 'closed-signup@example.com' })
    const token = await signIn('closed-signup@example.com')

    const response = await request('POST', '/organisations', {
      token,
      body: { name: 'Mine', handle: 'mine-closed', workspace: { name: 'Main', timeZone: 'UTC' } },
    })

    expect(response.status).toBe(404)
  })
})
