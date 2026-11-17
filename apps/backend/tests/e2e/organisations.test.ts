import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

type MeResponse = {
  organisations: { id: string; role: string }[]
  workspaces: { id: string; organisation_id: string; role: string }[]
  user: { id: string }
}

const createBody = (handle: string) => ({
  name: 'Greenfield School',
  handle,
  workspace: { name: 'North', timeZone: 'Europe/London' },
})

describe('organisations over HTTP', () => {
  it('should create an organisation and show it on /me', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('founder@example.com')

    const response = await request('POST', '/organisations', { token, body: createBody('greenfield') })
    expect(response.status).toBe(201)

    const me = (await (await request('GET', '/me', { token })).json()) as MeResponse
    expect(me.organisations).toEqual([expect.objectContaining({ role: 'owner' })])
    expect(me.workspaces).toEqual([expect.objectContaining({ role: 'admin' })])
  })

  it('should answer 404 for /organisations when sign-up is closed', async () => {
    const { request, signIn } = createTestApp(testDatabase, { settings: { SIGNUP: 'closed' } })
    const token = await signIn('closed@example.com')

    const response = await request('POST', '/organisations', { token, body: createBody('closed-signup') })

    expect(response.status).toBe(404)
  })

  it('should refuse a handle with spaces', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('spaces@example.com')

    const response = await request('POST', '/organisations', { token, body: createBody('has spaces') })

    expect(response.status).toBe(422)
  })

  it('should refuse a time zone that does not exist', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('zone@example.com')

    const response = await request('POST', '/organisations', {
      token,
      body: { ...createBody('bad-zone'), workspace: { name: 'North', timeZone: 'Mars/Olympus' } },
    })

    expect(response.status).toBe(422)
  })

  it('should answer 409 when the handle is taken', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('taken@example.com')
    await request('POST', '/organisations', { token, body: createBody('taken') })

    const response = await request('POST', '/organisations', { token, body: createBody('taken') })

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ error: { code: 'handle_taken' } })
  })

  it('should refuse to create an organisation without signing in', async () => {
    const { request } = createTestApp(testDatabase)

    const response = await request('POST', '/organisations', { body: createBody('anonymous') })

    expect(response.status).toBe(401)
  })

  it('should let the owner add a workspace, and refuse anyone else with 403', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('workspace-owner@example.com')
    const strangerToken = await signIn('workspace-stranger@example.com')
    const created = (await (
      await request('POST', '/organisations', { token: ownerToken, body: createBody('workspaces') })
    ).json()) as { organisation: { id: string } }
    const path = `/organisations/${created.organisation.id}/workspaces`

    const ownerResponse = await request('POST', path, { token: ownerToken, body: { name: 'South', timeZone: 'UTC' } })
    const strangerResponse = await request('POST', path, {
      token: strangerToken,
      body: { name: 'East', timeZone: 'UTC' },
    })

    expect(ownerResponse.status).toBe(201)
    expect(strangerResponse.status).toBe(403)
  })

  it('should answer 404 for an organisation id that is not a UUID', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('bad-id@example.com')

    const response = await request('POST', '/organisations/not-a-uuid/workspaces', {
      token,
      body: { name: 'South', timeZone: 'UTC' },
    })

    expect(response.status).toBe(404)
  })
})
