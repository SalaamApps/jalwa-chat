import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('labels over HTTP', () => {
  it('should make a group and labels, and put them on a room and a person', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('labels@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token,
        body: { name: 'School', handle: 'labels-school', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { organisation: { id: string }; workspace: { id: string } }
    const organisationId = created.organisation.id
    const workspaceId = created.workspace.id
    const { room } = (await (
      await request('POST', `/workspaces/${workspaceId}/rooms`, { token, body: { name: 'Year 7' } })
    ).json()) as { room: { id: string } }
    const { user } = (await (await request('GET', '/me', { token })).json()) as { user: { id: string } }

    const groupResponse = await request('POST', '/labels/groups', {
      token,
      body: { organisationId, workspaceId, appliesTo: 'rooms', name: 'Branch', selection: 'one' },
    })
    expect(groupResponse.status).toBe(201)
    const { group } = (await groupResponse.json()) as { group: { id: string } }

    const north = (await (
      await request('POST', '/labels', {
        token,
        body: { organisationId, groupId: group.id, appliesTo: 'rooms', name: 'North', color: '#2266aa' },
      })
    ).json()) as { label: { id: string } }
    const teacher = (await (
      await request('POST', '/labels', {
        token,
        body: { organisationId, appliesTo: 'people', name: 'Teacher', shownBesideName: true },
      })
    ).json()) as { label: { id: string } }

    expect(
      (await request('PUT', `/rooms/${room.id}/labels`, { token, body: { labelIds: [north.label.id] } })).status,
    ).toBe(204)
    expect(
      (
        await request('PUT', `/workspaces/${workspaceId}/members/${user.id}/labels`, {
          token,
          body: { labelIds: [teacher.label.id] },
        })
      ).status,
    ).toBe(204)
    expect(
      (await request('PUT', `/workspaces/${workspaceId}/default-grouping`, { token, body: { groupIds: [group.id] } }))
        .status,
    ).toBe(204)
    expect((await request('PATCH', `/labels/${north.label.id}`, { token, body: { name: 'North site' } })).status).toBe(
      200,
    )

    const { members } = (await (await request('GET', `/workspaces/${workspaceId}/members`, { token })).json()) as {
      members: { id: string; label_ids: string[] }[]
    }
    expect(members.find((member) => member.id === user.id)?.label_ids).toEqual([teacher.label.id])
  })

  it('should read a label with whether it shows beside names, for those who may change it', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('label-reads@example.com')
    const { organisation } = (await (
      await request('POST', '/organisations', {
        token,
        body: { name: 'School', handle: 'label-reads', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { organisation: { id: string } }
    const makeLabel = async (body: object) =>
      (
        (await (
          await request('POST', '/labels', { token, body: { organisationId: organisation.id, ...body } })
        ).json()) as { label: { id: string } }
      ).label
    const coach = await makeLabel({ appliesTo: 'people', name: 'Coach', shownBesideName: true })
    const north = await makeLabel({ appliesTo: 'rooms', name: 'North' })

    expect(await (await request('GET', `/labels/${coach.id}`, { token })).json()).toMatchObject({
      label: { name: 'Coach', shown_beside_name: true },
    })
    expect(await (await request('GET', `/labels/${north.id}`, { token })).json()).toMatchObject({
      label: { name: 'North', shown_beside_name: null },
    })

    const stranger = await signIn('label-stranger@example.com')
    expect((await request('GET', `/labels/${coach.id}`, { token: stranger })).status).toBe(403)
    expect((await request('GET', `/labels/${crypto.randomUUID()}`, { token })).status).toBe(404)
  })

  it('should delete an unused label and an empty group, and answer 409 for ones in use', async () => {
    const { request, signIn } = createTestApp(testDatabase)
    const token = await signIn('label-deletes@example.com')
    const created = (await (
      await request('POST', '/organisations', {
        token,
        body: { name: 'School', handle: 'label-deletes', workspace: { name: 'Main', timeZone: 'UTC' } },
      })
    ).json()) as { organisation: { id: string }; workspace: { id: string } }
    const organisationId = created.organisation.id
    const { room } = (await (
      await request('POST', `/workspaces/${created.workspace.id}/rooms`, { token, body: { name: 'Year 7' } })
    ).json()) as { room: { id: string } }
    const { group } = (await (
      await request('POST', '/labels/groups', {
        token,
        body: { organisationId, appliesTo: 'rooms', name: 'Branch', selection: 'many' },
      })
    ).json()) as { group: { id: string } }
    const makeLabel = async (name: string) =>
      (
        (await (
          await request('POST', '/labels', {
            token,
            body: { organisationId, groupId: group.id, appliesTo: 'rooms', name },
          })
        ).json()) as { label: { id: string } }
      ).label
    const used = await makeLabel('North')
    const unused = await makeLabel('Nrth')
    await request('PUT', `/rooms/${room.id}/labels`, { token, body: { labelIds: [used.id] } })

    expect((await request('DELETE', `/labels/${used.id}`, { token })).status).toBe(409)
    expect((await request('DELETE', `/labels/${unused.id}`, { token })).status).toBe(204)
    expect((await request('DELETE', `/labels/groups/${group.id}`, { token })).status).toBe(409)
    await request('PUT', `/rooms/${room.id}/labels`, { token, body: { labelIds: [] } })
    expect((await request('DELETE', `/labels/${used.id}`, { token })).status).toBe(204)
    expect((await request('DELETE', `/labels/groups/${group.id}`, { token })).status).toBe(204)
  })
})
