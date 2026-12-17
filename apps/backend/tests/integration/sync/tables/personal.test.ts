import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { describe, expect, it } from 'vitest'

import { makeReadCursorId } from '../../../../src/domains/reading/setReadCursor.ts'
import createTestDevice, { patch, put, remove } from '../../../harness/crudEntries.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString()

const setUp = async () => {
  const context = await setUpRoomWithMembers(testDatabase.db)
  const janeDevice = createTestDevice(testDatabase, context.jane)
  const ids = Array.from({ length: 3 }, () => crypto.randomUUID())
  await janeDevice.send(
    ...ids.map((id) => [
      put('message', id, { room_id: context.room.id, content: 'Hi', client_created_at: new Date().toISOString() }),
    ]),
  )
  const { last_seq: lastSeq } = await testDatabase.db
    .selectFrom('app.room')
    .select('last_seq')
    .where('id', '=', context.room.id)
    .executeTakeFirstOrThrow()
  return { ...context, janeDevice, messageIds: ids, lastSeq }
}

describe('read cursor uploads', () => {
  it('should move forward with a PUT and a PATCH, and never back', async () => {
    const { room, jane, janeDevice, lastSeq } = await setUp()
    const id = makeReadCursorId(jane.userId, room.id)
    const read = () =>
      testDatabase.db
        .selectFrom('sync.read_cursor')
        .select(['read_seq', 'received_seq'])
        .where('id', '=', id)
        .executeTakeFirst()

    await janeDevice.send([put('read_cursor', id, { room_id: room.id, read_seq: lastSeq - 1, received_seq: lastSeq })])
    await janeDevice.send([patch('read_cursor', id, { read_seq: lastSeq })])
    await janeDevice.send([patch('read_cursor', id, { read_seq: 1 })])

    expect(await read()).toEqual({ read_seq: lastSeq, received_seq: lastSeq })
  })
})

describe('preference uploads', () => {
  it('should set a room preference with a PUT, and change it with a PATCH that names no room', async () => {
    const { room, jane, janeDevice } = await setUp()
    const id = makeKeyedId('room_preference', jane.userId, room.id)

    await janeDevice.send([put('room_preference', id, { room_id: room.id, pinned: true, updated_at: ago(20) })])
    await janeDevice.send([patch('room_preference', id, { notification_level: 'none', updated_at: ago(10) })])

    const row = await testDatabase.db
      .selectFrom('sync.room_preference')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirstOrThrow()
    expect(row).toMatchObject({ pinned: true, notification_level: 'none' })
  })

  it('should set account preferences', async () => {
    const { jane, janeDevice } = await setUp()
    const id = makeKeyedId('user_preference', jane.userId)

    await janeDevice.send([
      put('user_preference', id, { quick_reactions: ['🙏'], digest: 'off', room_sort: 'name', updated_at: ago(2) }),
      // A later change to another list keeps the room list's order
      patch('user_preference', id, { task_sort: 'newest', updated_at: ago(1) }),
    ])

    const row = await testDatabase.db
      .selectFrom('sync.user_preference')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirstOrThrow()
    expect(row).toMatchObject({ quick_reactions: ['🙏'], digest: 'off', room_sort: 'name', task_sort: 'newest' })
  })

  it('should refuse a list order the app does not know', async () => {
    const { jane, janeDevice } = await setUp()

    await janeDevice.send([
      put('user_preference', makeKeyedId('user_preference', jane.userId), { saved_sort: 'random', updated_at: ago(1) }),
    ])

    expect(await janeDevice.readRejections()).toHaveLength(1)
  })

  it('should reject a room preference for a room the person cannot read', async () => {
    const { room, olly } = await setUp()
    const ollyDevice = createTestDevice(testDatabase, olly)

    await ollyDevice.send([
      put('room_preference', makeKeyedId('room_preference', olly.userId, room.id), {
        room_id: room.id,
        pinned: true,
        updated_at: ago(1),
      }),
    ])

    expect((await ollyDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual(['forbidden'])
  })
})

describe('saved message and hidden person uploads', () => {
  it('should save, change the reminder and unsave', async () => {
    const { jane, janeDevice, messageIds } = await setUp()
    const messageId = messageIds[0] ?? ''
    const id = makeKeyedId('saved_message', jane.userId, messageId)
    const read = () =>
      testDatabase.db.selectFrom('sync.saved_message').select('remind_at').where('id', '=', id).executeTakeFirst()
    const remindAt = new Date(Date.now() + 3_600_000)

    await janeDevice.send([put('saved_message', id, { message_id: messageId, saved_at: ago(5) })])
    await janeDevice.send([patch('saved_message', id, { remind_at: remindAt.toISOString() })])
    expect((await read())?.remind_at).toEqual(remindAt)

    await janeDevice.send([remove('saved_message', id)])
    expect(await read()).toBeUndefined()
  })

  it('should keep a reminder when a write leaves it out, as an older app would', async () => {
    const { jane, janeDevice, messageIds } = await setUp()
    const messageId = messageIds[0] ?? ''
    const id = makeKeyedId('saved_message', jane.userId, messageId)
    const read = () =>
      testDatabase.db.selectFrom('sync.saved_message').select('remind_at').where('id', '=', id).executeTakeFirst()
    const remindAt = new Date(Date.now() + 3_600_000)
    await janeDevice.send([
      put('saved_message', id, { message_id: messageId, saved_at: ago(5), remind_at: remindAt.toISOString() }),
    ])

    await janeDevice.send([put('saved_message', id, { message_id: messageId, saved_at: ago(5) })])
    await janeDevice.send([patch('saved_message', id, { saved_at: ago(4) })])
    expect((await read())?.remind_at).toEqual(remindAt)

    await janeDevice.send([patch('saved_message', id, { remind_at: null })])
    expect((await read())?.remind_at).toBeNull()
  })

  it('should keep a reminder done through other changes, and clear it when the time changes', async () => {
    const { jane, janeDevice, messageIds } = await setUp()
    const messageId = messageIds[0] ?? ''
    const id = makeKeyedId('saved_message', jane.userId, messageId)
    const read = () =>
      testDatabase.db
        .selectFrom('sync.saved_message')
        .select(['remind_at', 'completed_at'])
        .where('id', '=', id)
        .executeTakeFirstOrThrow()
    const remindAt = new Date(Date.now() + 3_600_000)
    await janeDevice.send([
      put('saved_message', id, { message_id: messageId, saved_at: ago(5), remind_at: remindAt.toISOString() }),
    ])

    await janeDevice.send([patch('saved_message', id, { completed_at: ago(1) })])
    await janeDevice.send([patch('saved_message', id, { saved_at: ago(4) })])
    const done = await read()
    expect(done.remind_at).toEqual(remindAt)
    expect(done.completed_at).not.toBeNull()

    const later = new Date(Date.now() + 7_200_000)
    await janeDevice.send([patch('saved_message', id, { remind_at: later.toISOString() })])
    expect(await read()).toEqual({ remind_at: later, completed_at: null })
  })

  it('should hide and show a member, and reject hiding an admin', async () => {
    const { jane, sam, ownerActor, janeDevice } = await setUp()
    const id = makeKeyedId('hidden_person', jane.userId, sam.userId)

    await janeDevice.send([put('hidden_person', id, { hidden_user_id: sam.userId })])
    expect(
      await testDatabase.db.selectFrom('sync.hidden_person').select('id').where('id', '=', id).execute(),
    ).toHaveLength(1)

    await janeDevice.send([remove('hidden_person', id)])
    expect(await testDatabase.db.selectFrom('sync.hidden_person').select('id').where('id', '=', id).execute()).toEqual(
      [],
    )

    await janeDevice.send([
      put('hidden_person', makeKeyedId('hidden_person', jane.userId, ownerActor.userId), {
        hidden_user_id: ownerActor.userId,
      }),
    ])
    expect((await janeDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual(['cannot_hide_admin'])
  })
})

describe('dismissing rejected writes', () => {
  it('should let a person dismiss their own rejection, and nobody else', async () => {
    const { room, olly, sam } = await setUp()
    const ollyDevice = createTestDevice(testDatabase, olly)
    await ollyDevice.send([
      put('message', crypto.randomUUID(), {
        room_id: room.id,
        content: 'Refused',
        client_created_at: new Date().toISOString(),
      }),
    ])
    const [rejection] = await ollyDevice.readRejections()
    const rejectionId = rejection?.id ?? ''

    await createTestDevice(testDatabase, sam).send([remove('write_rejection', rejectionId)])
    expect(await ollyDevice.readRejections()).toHaveLength(1)

    await ollyDevice.send([remove('write_rejection', rejectionId)])
    expect(await ollyDevice.readRejections()).toEqual([])
  })
})
