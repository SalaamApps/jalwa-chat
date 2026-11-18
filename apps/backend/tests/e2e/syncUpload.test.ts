import { describe, expect, it } from 'vitest'

import createTestApp from '../harness/createTestApp.ts'
import setupTestDatabase from '../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const setUp = async (settings: Record<string, string> = {}) => {
  const { request, signIn } = createTestApp(testDatabase, { settings })
  const token = await signIn(`sync-${crypto.randomUUID()}@example.com`)
  const created = (await (
    await request('POST', '/organisations', {
      token,
      body: {
        name: 'School',
        handle: `sync-${crypto.randomUUID().slice(0, 8)}`,
        workspace: { name: 'Main', timeZone: 'UTC' },
      },
    })
  ).json()) as { workspace: { id: string } }
  const room = (
    (await (
      await request('POST', `/workspaces/${created.workspace.id}/rooms`, { token, body: { name: 'Staff' } })
    ).json()) as {
      room: { id: string }
    }
  ).room
  return { request, token, roomId: room.id }
}

const batch = (crud: unknown[], schemaVersion = 1) => ({ schema_version: schemaVersion, client_id: 'phone-1', crud })

const messageEntry = (roomId: string, opId: number, txId: number, content: string) => ({
  op_id: opId,
  op: 'PUT',
  type: 'message',
  id: crypto.randomUUID(),
  tx_id: txId,
  data: { room_id: roomId, content, client_created_at: new Date().toISOString() },
})

describe('POST /sync/upload', () => {
  it('should apply a batch and report what happened', async () => {
    const { request, token, roomId } = await setUp()

    const response = await request('POST', '/sync/upload', {
      token,
      body: batch([
        messageEntry(roomId, 1, 1, 'One'),
        messageEntry(roomId, 2, 2, 'Two'),
        { op_id: 3, op: 'PUT', type: 'room', id: crypto.randomUUID(), tx_id: 3, data: {} },
      ]),
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ applied: 2, rejected: 1, parked: 0 })
  })

  it('should take a batch over the 1 MB limit other requests have', async () => {
    const { request, token, roomId } = await setUp()
    const crud = Array.from({ length: 150 }, (_, index) =>
      messageEntry(roomId, index + 1, index + 1, 'a'.repeat(10_000)),
    )

    const response = await request('POST', '/sync/upload', { token, body: batch(crud) })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ applied: 150, rejected: 0, parked: 0 })
  })

  it('should refuse a batch over 8 MB before reading it', async () => {
    const { request, token, roomId } = await setUp()

    const response = await request('POST', '/sync/upload', {
      token,
      body: batch([messageEntry(roomId, 1, 1, 'a'.repeat(9 * 1024 * 1024))]),
    })

    expect(response.status).toBe(413)
    expect(await response.json()).toMatchObject({ error: { code: 'request_too_large' } })
  })

  it('should refuse an upload without a session', async () => {
    const { request, roomId } = await setUp()

    const response = await request('POST', '/sync/upload', { body: batch([messageEntry(roomId, 1, 1, 'Anonymous')]) })

    expect(response.status).toBe(401)
  })

  it('should answer 426 to an app below the minimum schema version', async () => {
    const { request, token, roomId } = await setUp({ MIN_UPLOAD_SCHEMA_VERSION: '2' })

    const response = await request('POST', '/sync/upload', {
      token,
      body: batch([messageEntry(roomId, 1, 1, 'Old app')], 1),
    })

    expect(response.status).toBe(426)
    expect(await response.json()).toMatchObject({ error: { code: 'upgrade_required' } })
  })

  it('should answer 422 to a batch that is not a batch', async () => {
    const { request, token } = await setUp()

    const response = await request('POST', '/sync/upload', { token, body: { crud: 'nope' } })

    expect(response.status).toBe(422)
  })

  it('should tell the app the current and minimum schema versions, signed in or not', async () => {
    const { request } = await setUp({ MIN_UPLOAD_SCHEMA_VERSION: '1' })

    const response = await request('GET', '/sync/version')

    expect(await response.json()).toEqual({ currentSchemaVersion: 1, minimumSchemaVersion: 1 })
  })
})
