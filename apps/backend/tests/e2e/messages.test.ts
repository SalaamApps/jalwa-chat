import { describe, expect, it } from 'vitest'

import addTestMemberOverHttp from '../harness/factories/addTestMemberOverHttp.ts'
import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

type MessageBody = { id: string; seq: number; content: string; deleted_at: string | null; edited_at: string | null }

const setUp = async () => {
  const { request, signIn } = createTestApp(testDatabase)
  const ownerToken = await signIn(`owner-${crypto.randomUUID()}@example.com`)
  const created = (await (
    await request('POST', '/organisations', {
      token: ownerToken,
      body: {
        name: 'School',
        handle: `m-${crypto.randomUUID().slice(0, 8)}`,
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
  const jane = await addMember()
  const sam = await addMember()
  const room = (
    (await (
      await request('POST', `/workspaces/${created.workspace.id}/rooms`, {
        token: ownerToken,
        body: { name: 'Year 7', memberUserIds: [jane.userId, sam.userId] },
      })
    ).json()) as { room: { id: string } }
  ).room
  return { request, ownerToken, workspaceId: created.workspace.id, jane, sam, room, addMember }
}

describe('messages over HTTP', () => {
  it('should post, read, edit and delete a message', async () => {
    const { request, jane, sam, room } = await setUp()

    const postResponse = await request('POST', `/rooms/${room.id}/messages`, {
      token: jane.token,
      body: { content: 'Helo' },
    })
    expect(postResponse.status).toBe(201)
    const { message } = (await postResponse.json()) as { message: MessageBody }

    const { messages } = (await (await request('GET', `/rooms/${room.id}/messages`, { token: sam.token })).json()) as {
      messages: MessageBody[]
    }
    expect(messages.map((row) => row.content)).toContain('Helo')

    const editResponse = await request('PATCH', `/messages/${message.id}`, {
      token: jane.token,
      body: { content: 'Hello', editBaseAt: null },
    })
    expect(editResponse.status).toBe(200)

    const staleResponse = await request('PATCH', `/messages/${message.id}`, {
      token: jane.token,
      body: { content: 'Hello!', editBaseAt: null },
    })
    expect(staleResponse.status).toBe(409)
    expect(await staleResponse.json()).toMatchObject({ error: { code: 'edited_elsewhere' } })

    expect((await request('DELETE', `/messages/${message.id}`, { token: jane.token })).status).toBe(204)
    const after = (await (await request('GET', `/rooms/${room.id}/messages`, { token: sam.token })).json()) as {
      messages: MessageBody[]
    }
    expect(after.messages.find((row) => row.id === message.id)).toMatchObject({ content: '' })
  })

  it('should refuse to show a room to someone who is not in it', async () => {
    const { request, room, addMember } = await setUp()
    const outsider = await addMember()

    expect((await request('GET', `/rooms/${room.id}/messages`, { token: outsider.token })).status).toBe(403)
    expect(
      (await request('POST', `/rooms/${room.id}/messages`, { token: outsider.token, body: { content: 'Hi' } })).status,
    ).toBe(403)
  })

  it('should refuse an empty message and one over the length limit', async () => {
    const { request, jane, room } = await setUp()

    expect(
      (await request('POST', `/rooms/${room.id}/messages`, { token: jane.token, body: { content: '   ' } })).status,
    ).toBe(422)
    expect(
      (
        await request('POST', `/rooms/${room.id}/messages`, {
          token: jane.token,
          body: { content: 'x'.repeat(10_001) },
        })
      ).status,
    ).toBe(422)
  })

  it('should page through messages by seq', async () => {
    const { request, jane, room } = await setUp()
    for (let index = 0; index < 5; index++) {
      await request('POST', `/rooms/${room.id}/messages`, { token: jane.token, body: { content: `Message ${index}` } })
    }

    const first = (await (
      await request('GET', `/rooms/${room.id}/messages?limit=2`, { token: jane.token })
    ).json()) as {
      messages: MessageBody[]
    }
    const second = (await (
      await request('GET', `/rooms/${room.id}/messages?limit=2&beforeSeq=${first.messages.at(-1)?.seq ?? 0}`, {
        token: jane.token,
      })
    ).json()) as { messages: MessageBody[] }

    expect(first.messages.map((row) => row.content)).toEqual(['Message 4', 'Message 3'])
    expect(second.messages.map((row) => row.content)).toEqual(['Message 2', 'Message 1'])
  })

  it('should forward several messages in the order given, and one by its own route', async () => {
    const { request, ownerToken, workspaceId, jane, room } = await setUp()
    const post = async (content: string) =>
      (
        (await (
          await request('POST', `/rooms/${room.id}/messages`, { token: jane.token, body: { content } })
        ).json()) as {
          message: MessageBody
        }
      ).message.id
    const first = await post('First')
    const second = await post('Second')
    const other = (
      (await (
        await request('POST', `/workspaces/${workspaceId}/rooms`, {
          token: ownerToken,
          body: { name: 'Staff', memberUserIds: [jane.userId] },
        })
      ).json()) as { room: { id: string } }
    ).room

    const tooMany = await request('POST', '/messages/forward', {
      token: jane.token,
      body: { messageIds: Array.from({ length: 31 }, () => crypto.randomUUID()), roomIds: [other.id] },
    })
    const several = await request('POST', '/messages/forward', {
      token: jane.token,
      body: { messageIds: [second, first], roomIds: [other.id] },
    })
    const one = await request('POST', `/messages/${first}/forward`, {
      token: jane.token,
      body: { roomIds: [other.id] },
    })

    expect(tooMany.status).toBe(422)
    expect(several.status).toBe(201)
    expect(one.status).toBe(201)
    const { messages } = (await (
      await request('GET', `/rooms/${other.id}/messages`, { token: jane.token })
    ).json()) as {
      messages: MessageBody[]
    }
    expect(messages.map((row) => row.content)).toEqual(['First', 'First', 'Second'])
  })
})
