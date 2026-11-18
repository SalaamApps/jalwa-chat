import { describe, expect, it } from 'vitest'

import addTestMemberOverHttp from '../harness/factories/addTestMemberOverHttp.ts'
import createTestApp from '../harness/createTestApp.ts'
import readRoomState from '../harness/readRoomState.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const setUp = async () => {
  const { request, signIn } = createTestApp(testDatabase)
  const ownerToken = await signIn(`owner-${crypto.randomUUID()}@example.com`)
  const created = (await (
    await request('POST', '/organisations', {
      token: ownerToken,
      body: {
        name: 'School',
        handle: `s-${crypto.randomUUID().slice(0, 8)}`,
        workspace: { name: 'Main', timeZone: 'UTC' },
      },
    })
  ).json()) as { organisation: { id: string }; workspace: { id: string } }

  const addMember = () =>
    addTestMemberOverHttp({
      signIn,
      testDatabase,
      organisationId: created.organisation.id,
      workspaceId: created.workspace.id,
    })

  const createRoom = async (body: Record<string, unknown>) => {
    const response = await request('POST', `/workspaces/${created.workspace.id}/rooms`, { token: ownerToken, body })
    return { response, room: ((await response.json()) as { room: { id: string } }).room }
  }

  return { request, ownerToken, workspaceId: created.workspace.id, addMember, createRoom }
}

describe('rooms over HTTP', () => {
  it('should walk through a room from creation to a member leaving', async () => {
    const { request, ownerToken, addMember, createRoom } = await setUp()
    const jane = await addMember()
    const sam = await addMember()

    const { response, room } = await createRoom({ name: 'Year 7', memberUserIds: [jane.userId] })
    expect(response.status).toBe(201)

    const addResponse = await request('POST', `/rooms/${room.id}/members`, {
      token: ownerToken,
      body: { userIds: [sam.userId] },
    })
    expect(addResponse.status).toBe(204)

    const adminResponse = await request('PUT', `/rooms/${room.id}/admins/${jane.userId}`, { token: ownerToken })
    expect(adminResponse.status).toBe(204)

    const renameResponse = await request('PATCH', `/rooms/${room.id}`, { token: jane.token, body: { name: 'Year 7A' } })
    expect(renameResponse.status).toBe(200)

    const leaveResponse = await request('POST', `/rooms/${room.id}/leave`, { token: sam.token })
    expect(leaveResponse.status).toBe(204)

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.activeMemberIds).toContain(jane.userId)
    expect(state.leftMemberIds).toContain(sam.userId)
    expect(state.userRooms.find((row) => row.user_id === jane.userId)?.name).toBe('Year 7A')
  })

  it('should answer 403 when a member tries to add people', async () => {
    const { request, addMember, createRoom } = await setUp()
    const jane = await addMember()
    const sam = await addMember()
    const { room } = await createRoom({ name: 'Year 8', memberUserIds: [jane.userId, sam.userId] })

    const response = await request('POST', `/rooms/${room.id}/members`, {
      token: jane.token,
      body: { userIds: [sam.userId] },
    })

    expect(response.status).toBe(403)
  })

  it('should answer 409 when removing someone a workspace room holds', async () => {
    const { request, ownerToken, addMember, createRoom } = await setUp()
    const jane = await addMember()
    const { room } = await createRoom({ name: 'Everyone', audience: 'workspace' })

    const response = await request('DELETE', `/rooms/${room.id}/members/${jane.userId}`, { token: ownerToken })

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ error: { code: 'room_membership_locked' } })
  })

  it('should answer 422 to an unknown post permission', async () => {
    const { createRoom } = await setUp()

    const { response } = await createRoom({ name: 'Odd', postPermission: 'nobody' })

    expect(response.status).toBe(422)
  })

  it('should answer 404 to a room that does not exist', async () => {
    const { request, ownerToken } = await setUp()

    const response = await request('PATCH', `/rooms/${crypto.randomUUID()}`, { token: ownerToken, body: { name: 'X' } })

    expect(response.status).toBe(404)
  })

  it('should make a room with auto-delete and forwarding off, and set the day it deletes itself', async () => {
    const { request, ownerToken, createRoom } = await setUp()
    const { response, room } = await createRoom({ name: 'Trip', autoDeleteHours: 24 })
    const deleteAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()

    const updated = await request('PATCH', `/rooms/${room.id}`, { token: ownerToken, body: { deleteAt } })
    const tooLong = await request('PATCH', `/rooms/${room.id}`, { token: ownerToken, body: { autoDeleteHours: 9000 } })

    expect(response.status).toBe(201)
    expect(updated.status).toBe(200)
    expect(await updated.json()).toMatchObject({
      room: { auto_delete_hours: 24, allow_forwarding: false, delete_at: deleteAt },
    })
    expect(tooLong.status).toBe(422)
  })
})
