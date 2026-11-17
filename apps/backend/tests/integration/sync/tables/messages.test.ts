import { describe, expect, it } from 'vitest'

import createTestDevice, { patch, put, remove } from '../../../harness/crudEntries.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const readMessage = (id: string) =>
  testDatabase.db.selectFrom('sync.message').selectAll().where('id', '=', id).executeTakeFirst()

const setUp = async () => {
  const context = await setUpRoomWithMembers(testDatabase.db)
  const janeDevice = createTestDevice(testDatabase, context.jane)
  const post = async (content = 'Hello', id: string = crypto.randomUUID(), extra: Record<string, unknown> = {}) => {
    await janeDevice.send([
      put('message', id, { room_id: context.room.id, content, client_created_at: new Date().toISOString(), ...extra }),
    ])
    return id
  }
  return { ...context, janeDevice, post }
}

describe('message uploads', () => {
  it('should post a PUT with the seq, week and times the backend sets', async () => {
    const { post } = await setUp()

    const id = await post('From the phone', crypto.randomUUID(), {
      seq: 999,
      week: '1999-01-04',
      workspace_id: crypto.randomUUID(),
    })

    const message = await readMessage(id)
    expect(message).toMatchObject({ content: 'From the phone' })
    expect(message?.seq).not.toBe(999)
    expect(message?.week).not.toBe('1999-01-04')
  })

  it('should post a reply and a thread reply', async () => {
    const { post } = await setUp()
    const rootId = await post('Root')

    const replyId = await post('Reply', crypto.randomUUID(), { reply_to_message_id: rootId })
    const threadId = await post('In the thread', crypto.randomUUID(), { thread_id: rootId })

    expect((await readMessage(replyId))?.reply_to_message_id).toBe(rootId)
    expect((await readMessage(threadId))?.thread_id).toBe(rootId)
  })

  it('should reject a PUT whose id another person already used', async () => {
    const { room, sam, post } = await setUp()
    const id = await post('Mine')
    const samDevice = createTestDevice(testDatabase, sam)

    await samDevice.send([
      put('message', id, { room_id: room.id, content: 'Hijack', client_created_at: new Date().toISOString() }),
    ])

    expect((await samDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual(['id_conflict'])
    expect((await readMessage(id))?.content).toBe('Mine')
  })

  it('should edit with a PATCH of content, edited_at and edit_base_at', async () => {
    const { janeDevice, post } = await setUp()
    const id = await post('Helo')

    await janeDevice.send([
      patch('message', id, { content: 'Hello', edited_at: new Date().toISOString(), edit_base_at: null }),
    ])

    expect((await readMessage(id))?.content).toBe('Hello')
  })

  it('should reject a stale edit as edited elsewhere, keeping what the device sent', async () => {
    const { jane, janeDevice, post } = await setUp()
    const id = await post('Original')
    await janeDevice.send([
      patch('message', id, {
        content: 'From the phone',
        edited_at: new Date(Date.now() - 1000).toISOString(),
        edit_base_at: null,
      }),
    ])
    const tabletDevice = createTestDevice(testDatabase, jane)

    await tabletDevice.send([
      patch('message', id, { content: 'From the tablet', edited_at: new Date().toISOString(), edit_base_at: null }),
    ])

    const [rejection] = await tabletDevice.readRejections()
    expect(rejection).toMatchObject({
      reason_code: 'edited_elsewhere',
      content: expect.objectContaining({ content: 'From the tablet' }) as unknown,
    })
    expect((await readMessage(id))?.content).toBe('From the phone')
  })

  it('should reject an edit with no edited_at', async () => {
    const { janeDevice, post } = await setUp()
    const id = await post()

    await janeDevice.send([patch('message', id, { content: 'No time' })])

    expect((await janeDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual(['validation_failed'])
  })

  it('should reject an edit of someone else message', async () => {
    const { sam, post } = await setUp()
    const id = await post()
    const samDevice = createTestDevice(testDatabase, sam)

    await samDevice.send([
      patch('message', id, { content: 'Not mine', edited_at: new Date().toISOString(), edit_base_at: null }),
    ])

    expect((await samDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual(['forbidden'])
  })

  it('should delete with a PATCH of deleted_at, and with a DELETE', async () => {
    const { janeDevice, post } = await setUp()
    const first = await post('First')
    const second = await post('Second')

    await janeDevice.send(
      [patch('message', first, { deleted_at: new Date().toISOString() })],
      [remove('message', second)],
    )

    for (const id of [first, second]) {
      const message = await readMessage(id)
      expect(message).toMatchObject({ content: '' })
      expect(message?.deleted_at).toBeInstanceOf(Date)
    }
  })

  it('should treat a PATCH that changes nothing it acts on as applied', async () => {
    const { janeDevice, post } = await setUp()
    const id = await post('Same')

    const result = await janeDevice.send([patch('message', id, { reply_to_message_id: null })])

    expect(result).toEqual({ applied: 1, rejected: 0, parked: 0 })
    expect((await readMessage(id))?.content).toBe('Same')
  })

  it('should reject a change to a message that does not exist', async () => {
    const { janeDevice } = await setUp()

    await janeDevice.send(
      [
        patch('message', crypto.randomUUID(), {
          content: 'x',
          edited_at: new Date().toISOString(),
          edit_base_at: null,
        }),
      ],
      [remove('message', crypto.randomUUID())],
    )

    expect((await janeDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual([
      'not_found',
      'not_found',
    ])
  })
})
