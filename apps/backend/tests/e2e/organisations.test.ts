import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import addTestMemberOverHttp from '../harness/factories/addTestMemberOverHttp.ts'
import createTestUser from '../harness/factories/createTestUser.ts'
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

  it('should say on /me whether people can create organisations', async () => {
    const open = createTestApp(testDatabase)
    const closed = createTestApp(testDatabase, { settings: { SIGNUP: 'closed' } })
    await createTestUser(testDatabase.db, { email: 'closed-me@example.com' })

    const openMe = await (await open.request('GET', '/me', { token: await open.signIn('open-me@example.com') })).json()
    const closedMe = await (
      await closed.request('GET', '/me', { token: await closed.signIn('closed-me@example.com') })
    ).json()

    expect(openMe).toMatchObject({ canCreateOrganisation: true })
    expect(closedMe).toMatchObject({ canCreateOrganisation: false })
  })

  it('should answer 404 for /organisations when sign-up is closed', async () => {
    const { request, signIn } = createTestApp(testDatabase, { settings: { SIGNUP: 'closed' } })
    await createTestUser(testDatabase.db, { email: 'closed@example.com' })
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

  it('should let the owner rename a workspace, show it on /me, and refuse anyone else with 403', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('rename-owner@example.com')
    const strangerToken = await signIn('rename-stranger@example.com')
    await request('POST', '/organisations', { token: ownerToken, body: createBody('renames') })
    const me = (await (await request('GET', '/me', { token: ownerToken })).json()) as MeResponse
    const path = `/workspaces/${me.workspaces[0]?.id}`

    const ownerResponse = await request('PATCH', path, { token: ownerToken, body: { name: 'South' } })
    const emptyResponse = await request('PATCH', path, { token: ownerToken, body: { name: '' } })
    const strangerResponse = await request('PATCH', path, { token: strangerToken, body: { name: 'East' } })
    const after = (await (await request('GET', '/me', { token: ownerToken })).json()) as {
      workspaces: { name: string }[]
    }

    expect(ownerResponse.status).toBe(200)
    expect(emptyResponse.status).toBe(422)
    expect(strangerResponse.status).toBe(403)
    expect(after.workspaces[0]?.name).toBe('South')
  })

  it('should let the owner rename the organisation and change its handle, refusing a bad or taken handle', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('org-rename-owner@example.com')
    const created = (await (
      await request('POST', '/organisations', { token: ownerToken, body: createBody('org-renames') })
    ).json()) as { organisation: { id: string } }
    await request('POST', '/organisations', { token: ownerToken, body: createBody('org-taken') })
    const path = `/organisations/${created.organisation.id}`

    const renamed = await request('PATCH', path, {
      token: ownerToken,
      body: { name: 'Greenfield Academy', handle: ' Greenfield-Academy ' },
    })
    const badHandle = await request('PATCH', path, { token: ownerToken, body: { handle: 'no spaces' } })
    const takenHandle = await request('PATCH', path, { token: ownerToken, body: { handle: 'org-taken' } })
    const me = (await (await request('GET', '/me', { token: ownerToken })).json()) as {
      organisations: { id: string; name: string; handle: string }[]
    }

    expect(await renamed.json()).toEqual({
      organisation: { name: 'Greenfield Academy', handle: 'greenfield-academy', archiveRetentionDays: 365 },
    })
    expect(badHandle.status).toBe(422)
    expect(takenHandle.status).toBe(409)
    expect(me.organisations.find((organisation) => organisation.id === created.organisation.id)).toMatchObject({
      name: 'Greenfield Academy',
      handle: 'greenfield-academy',
    })
  })

  it('should give the owner the organisation and how long its archive keeps messages, and refuse anyone else', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn('org-read-owner@example.com')
    const otherToken = await signIn('org-read-other@example.com')
    const created = (await (
      await request('POST', '/organisations', { token: ownerToken, body: createBody('org-reads') })
    ).json()) as { organisation: { id: string } }
    const path = `/organisations/${created.organisation.id}`
    await request('PATCH', path, { token: ownerToken, body: { archiveRetentionDays: 730 } })

    const read = await request('GET', path, { token: ownerToken })
    const refused = await request('GET', path, { token: otherToken })

    expect(await read.json()).toEqual({
      organisation: { name: 'Greenfield School', handle: 'org-reads', archiveRetentionDays: 730 },
    })
    expect(refused.status).toBe(403)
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

  it('should stop one account creating more than five organisations a day', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('prolific@example.com')

    const statuses: number[] = []
    for (let index = 0; index < 6; index++) {
      const response = await request('POST', '/organisations', { token, body: createBody(`prolific-${index}`) })
      statuses.push(response.status)
    }

    expect(statuses).toEqual([201, 201, 201, 201, 201, 429])
  })
})

describe('owners over HTTP', () => {
  const setUp = async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const ownerToken = await signIn(`owner-${crypto.randomUUID()}@example.com`)
    const created = (await (
      await request('POST', '/organisations', {
        token: ownerToken,
        body: createBody(`o-${crypto.randomUUID().slice(0, 8)}`),
      })
    ).json()) as { organisation: { id: string } }
    return { request, signIn, ownerToken, organisationId: created.organisation.id }
  }

  it('should answer 404 when the person is not in the organisation', async () => {
    const { request, signIn, ownerToken, organisationId } = await setUp()
    const strangerToken = await signIn(`stranger-${crypto.randomUUID()}@example.com`)
    const stranger = (await (await request('GET', '/me', { token: strangerToken })).json()) as MeResponse

    const response = await request('POST', `/organisations/${organisationId}/owners`, {
      token: ownerToken,
      body: { userId: stranger.user.id },
    })

    expect(response.status).toBe(404)
  })

  it('should answer 403 to someone who is not an owner', async () => {
    const { request, signIn, organisationId } = await setUp()
    const strangerToken = await signIn(`not-owner-${crypto.randomUUID()}@example.com`)

    const response = await request('POST', `/organisations/${organisationId}/owners`, {
      token: strangerToken,
      body: { userId: crypto.randomUUID() },
    })

    expect(response.status).toBe(403)
  })
})

describe('blocked words over HTTP', () => {
  it('should let an owner set the words, and censor messages with them', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('words-owner@example.com')
    const created = (await (
      await request('POST', '/organisations', { token, body: createBody('words-school') })
    ).json()) as {
      organisation: { id: string }
      workspace: { id: string }
    }
    const room = (
      (await (
        await request('POST', `/workspaces/${created.workspace.id}/rooms`, { token, body: { name: 'Staff' } })
      ).json()) as { room: { id: string } }
    ).room

    const putResponse = await request('PUT', `/organisations/${created.organisation.id}/blocked-words`, {
      token,
      body: { words: ['Rude'] },
    })
    expect(await putResponse.json()).toEqual({ words: ['rude'] })

    const posted = (await (
      await request('POST', `/rooms/${room.id}/messages`, { token, body: { content: 'so rude' } })
    ).json()) as { message: { content: string } }
    expect(posted.message.content).toBe('so ****')
  })

  it('should refuse a phrase with spaces', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('words-owner-2@example.com')
    const created = (await (
      await request('POST', '/organisations', { token, body: createBody('words-school-2') })
    ).json()) as {
      organisation: { id: string }
    }

    const response = await request('PUT', `/organisations/${created.organisation.id}/blocked-words`, {
      token,
      body: { words: ['two words'] },
    })

    expect(response.status).toBe(422)
  })
})

describe('roles over HTTP', () => {
  it('should make a member an admin and an owner, then neither, and refuse a role that does not exist', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('roles-owner@example.com')
    const { organisation, workspace } = (await (
      await request('POST', '/organisations', { token, body: createBody('roles-school') })
    ).json()) as { organisation: { id: string }; workspace: { id: string } }
    const member = await addTestMemberOverHttp({
      signIn,
      testDatabase,
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    const rolePath = `/workspaces/${workspace.id}/members/${member.userId}/role`
    const rolesOf = async () => {
      const me = (await (await request('GET', '/me', { token: member.token })).json()) as MeResponse
      return [me.organisations[0]?.role, me.workspaces[0]?.role]
    }

    expect((await request('PUT', rolePath, { token, body: { role: 'admin' } })).status).toBe(204)
    expect(await rolesOf()).toEqual(['member', 'admin'])

    await request('POST', `/organisations/${organisation.id}/owners`, { token, body: { userId: member.userId } })
    expect(await rolesOf()).toEqual(['owner', 'admin'])
    expect((await request('PUT', rolePath, { token, body: { role: 'member' } })).status).toBe(409)

    const removed = await request('DELETE', `/organisations/${organisation.id}/owners/${member.userId}`, { token })
    expect(removed.status).toBe(204)
    expect((await request('PUT', rolePath, { token, body: { role: 'member' } })).status).toBe(204)
    expect(await rolesOf()).toEqual(['member', 'member'])

    expect((await request('PUT', rolePath, { token, body: { role: 'king' } })).status).toBe(422)
  })

  it('should give a role by id, list the roles, and refuse a body naming both or neither, or a role elsewhere', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('role-ids-owner@example.com')
    const { organisation, workspace } = (await (
      await request('POST', '/organisations', { token, body: createBody('role-ids-school') })
    ).json()) as { organisation: { id: string }; workspace: { id: string } }
    const member = await addTestMemberOverHttp({
      signIn,
      testDatabase,
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    const rolePath = `/workspaces/${workspace.id}/members/${member.userId}/role`
    const { roles } = (await (await request('GET', `/workspaces/${workspace.id}/roles`, { token })).json()) as {
      roles: { id: string; name: string }[]
    }
    const managerId = roles.find((role) => role.name === 'Manager')?.id ?? ''
    // A standard user lists nobody, so has no roles to give
    expect((await request('GET', `/workspaces/${workspace.id}/roles`, { token: member.token })).status).toBe(403)

    expect((await request('PUT', rolePath, { token, body: { roleId: managerId } })).status).toBe(204)
    expect((await request('PUT', rolePath, { token, body: { roleId: managerId, role: 'admin' } })).status).toBe(422)
    expect((await request('PUT', rolePath, { token, body: {} })).status).toBe(422)
    expect((await request('PUT', rolePath, { token, body: { roleId: randomUUID() } })).status).toBe(404)
  })

  it('should let an owner make, change and delete a role, refusing an action no role holds or a reach too narrow', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('custom-roles-owner@example.com')
    const { organisation, workspace } = (await (
      await request('POST', '/organisations', { token, body: createBody('custom-roles-school') })
    ).json()) as { organisation: { id: string }; workspace: { id: string } }
    const member = await addTestMemberOverHttp({
      signIn,
      testDatabase,
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    const rolesPath = `/organisations/${organisation.id}/roles`
    const body = { name: 'Head of Year', actions: ['member.list', 'room.create'], reach: 'shared_rooms' }

    const created = await request('POST', rolesPath, { token, body })
    expect(created.status).toBe(201)
    const { role } = (await created.json()) as { role: { id: string } }
    expect((await request('POST', rolesPath, { token, body: { ...body, name: 'HEAD OF YEAR' } })).status).toBe(409)
    expect((await request('POST', rolesPath, { token, body: { ...body, actions: ['role.manage'] } })).status).toBe(422)
    expect((await request('POST', rolesPath, { token, body: { ...body, actions: ['room.read_all'] } })).status).toBe(
      422,
    )
    expect((await request('GET', rolesPath, { token: member.token })).status).toBe(403)

    const changed = await request('PUT', `${rolesPath}/${role.id}`, { token, body: { ...body, name: 'Year lead' } })
    expect(await changed.json()).toMatchObject({ role: { name: 'Year lead' } })
    const { roles } = (await (await request('GET', rolesPath, { token })).json()) as {
      roles: { name: string; people_count: number }[]
    }
    expect(roles.at(-1)).toMatchObject({ name: 'Year lead', people_count: 0 })

    expect((await request('DELETE', `${rolesPath}/${role.id}`, { token })).status).toBe(204)
    expect((await request('DELETE', `${rolesPath}/${role.id}`, { token })).status).toBe(404)
  })
})
