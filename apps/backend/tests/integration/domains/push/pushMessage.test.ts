import { DevicePlatform } from '@jalwa/shared/devices'
import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { NotificationLevel } from '@jalwa/shared/preferences'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import { signPushReceipt } from '../../../../src/domains/push/pushReceipt.ts'
import { makeReadCursorId } from '../../../../src/domains/reading/setReadCursor.ts'
import leaveRoom from '../../../../src/domains/rooms/leaveRoom.ts'
import openSupportConversation from '../../../../src/domains/support/openSupportConversation.ts'
import pushMessageJob from '../../../../src/jobs/kinds/pushMessageJob.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import createRecordingMailer from '../../../harness/createRecordingMailer.ts'
import createRecordingPushSender from '../../../harness/createRecordingPushSender.ts'
import createTestApp from '../../../harness/createTestApp.ts'
import createTestStorage from '../../../harness/createTestStorage.ts'
import addTestDevice from '../../../harness/factories/addTestDevice.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'
import { TEST_SECRET_KEY } from '../../../harness/testSecretKey.ts'

const testDatabase = setupTestDatabase()

const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
  testDatabase.db.transaction().execute(action)

const addDevice = (userId: string, platform = DevicePlatform.ios) =>
  addTestDevice(testDatabase.db, userId, { platform })

const setPreference = (table: 'sync.room_preference' | 'sync.user_preference', values: Record<string, unknown>) =>
  testDatabase.db
    .insertInto(table)
    .values({ id: crypto.randomUUID(), updated_at: new Date(), ...values } as never)
    .execute()

const pushFor = async (messageId: string, invalidTokens: string[] = []) => {
  const { push, sent } = createRecordingPushSender({ invalidTokens })
  await pushMessageJob.run(
    { db: testDatabase.db, mailer: createRecordingMailer(), storage: createTestStorage(), push },
    { messageId },
  )
  return sent
}

describe('push', () => {
  it('should push to members who can read the message, with the room and the sender', async () => {
    const { ownerActor, room, jane, sam, olly } = await setUpRoomWithMembers(testDatabase.db)
    const [janeDevice, samDevice] = await Promise.all([
      addDevice(jane.userId),
      addDevice(sam.userId, DevicePlatform.android),
      addDevice(olly.userId),
      addDevice(ownerActor.userId),
    ])

    const message = await postTestMessage(testDatabase.db, ownerActor, {
      roomId: room.id,
      content: `*Hello* <@${jane.userId}>`,
    })
    const sent = await pushFor(message.id)

    expect(sent.map((notification) => [notification.token, notification.userId]).toSorted()).toEqual(
      [
        [janeDevice.token, jane.userId],
        [samDevice.token, sam.userId],
      ].toSorted(),
    )
    expect(sent[0]).toMatchObject({ title: room.name, roomId: room.id, messageId: message.id, important: false })
    expect(sent[0]?.body).toMatch(/^.+: Hello @.+$/)
    expect(sent[0]?.body).not.toContain('<@')
  })

  it('should follow notification levels, hidden people, mutes and quiet hours, and let @important through', async () => {
    const { ownerActor, room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const [janeDevice, samDevice] = await Promise.all([addDevice(jane.userId), addDevice(sam.userId)])
    await setPreference('sync.room_preference', {
      user_id: jane.userId,
      room_id: room.id,
      notification_level: NotificationLevel.mentions,
    })
    await setPreference('sync.user_preference', {
      user_id: sam.userId,
      quiet_hours_start: '00:00',
      quiet_hours_end: '23:59',
    })

    const plain = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Plain' })
    const mention = await postTestMessage(testDatabase.db, ownerActor, {
      roomId: room.id,
      content: `Hi <@${jane.userId}>`,
    })
    const important = await postTestMessage(testDatabase.db, ownerActor, {
      roomId: room.id,
      content: '<!important> Read this',
    })

    expect(await pushFor(plain.id)).toEqual([])
    expect((await pushFor(mention.id)).map((notification) => notification.token)).toEqual([janeDevice.token])
    expect((await pushFor(important.id)).map((notification) => notification.token).toSorted()).toEqual(
      [janeDevice.token, samDevice.token].toSorted(),
    )

    await testDatabase.db
      .insertInto('sync.hidden_person')
      .values({ id: crypto.randomUUID(), user_id: jane.userId, hidden_user_id: ownerActor.userId })
      .execute()
    expect((await pushFor(important.id)).map((notification) => notification.token)).toEqual([samDevice.token])
  })

  it('should skip signed-out devices and forget tokens that are no longer valid', async () => {
    const { ownerActor, room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const janeDevice = await addDevice(jane.userId)
    const samDevice = await addDevice(sam.userId)
    await testDatabase.db
      .updateTable('app.session')
      .set({ revoked_at: new Date() })
      .where('id', '=', samDevice.sessionId)
      .execute()
    const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id })

    const sent = await pushFor(message.id, [janeDevice.token])

    expect(sent.map((notification) => notification.token)).toEqual([janeDevice.token])
    const device = await testDatabase.db
      .selectFrom('app.device')
      .select('push_token')
      .where('user_id', '=', jane.userId)
      .executeTakeFirstOrThrow()
    expect(device.push_token).toBeNull()
  })

  it('should push a support message to every admin of the workspace, who have not joined it', async () => {
    const { ownerActor, workspace, jane } = await setUpRoomWithMembers(testDatabase.db)
    const ownerDevice = await addDevice(ownerActor.userId)
    await addDevice(jane.userId)
    const support = await run((trx) => openSupportConversation(trx, jane, { workspaceId: workspace.id }))
    const currentJane = await loadActor(testDatabase.db, jane.userId)

    const message = await postTestMessage(testDatabase.db, currentJane, { roomId: support.id, content: 'Help' })

    expect((await pushFor(message.id)).map((notification) => notification.token)).toEqual([ownerDevice.token])
  })
})

describe('push receipts', () => {
  const cursorOf = (userId: string, roomId: string) =>
    testDatabase.db
      .selectFrom('sync.read_cursor')
      .select(['read_seq', 'received_seq'])
      .where('id', '=', makeReadCursorId(userId, roomId, null, null))
      .executeTakeFirst()

  it('should push the message’s position, and take it back as received or read with its receipt', async () => {
    const app = createTestApp(testDatabase)
    const { ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    await addDevice(jane.userId)
    const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Hello' })
    const [sent] = await pushFor(message.id)
    expect(sent?.seq).toBe(message.seq)

    const receipt = signPushReceipt(TEST_SECRET_KEY, { userId: jane.userId, roomId: room.id, seq: message.seq })
    const post = (body: Record<string, unknown>) =>
      app.request('POST', '/push/receipts', {
        body: { userId: jane.userId, roomId: room.id, seq: message.seq, receipt, ...body },
      })

    const before = await cursorOf(jane.userId, room.id)
    expect((await post({ seq: message.seq + 1 })).status).toBe(401)
    expect((await post({ userId: ownerActor.userId })).status).toBe(401)
    expect(await cursorOf(jane.userId, room.id)).toEqual(before)

    expect((await post({})).status).toBe(204)
    expect(await cursorOf(jane.userId, room.id)).toEqual({ read_seq: before?.read_seq ?? 0, received_seq: message.seq })
    await setPreference('sync.room_preference', {
      id: makeKeyedId('room_preference', jane.userId, room.id),
      user_id: jane.userId,
      room_id: room.id,
      marked_unread: true,
      updated_at: new Date(Date.now() - 1000),
    })
    expect((await post({ read: true })).status).toBe(204)
    expect(await cursorOf(jane.userId, room.id)).toEqual({ read_seq: message.seq, received_seq: message.seq })
    const preference = await testDatabase.db
      .selectFrom('sync.room_preference')
      .select('marked_unread')
      .where('id', '=', makeKeyedId('room_preference', jane.userId, room.id))
      .executeTakeFirst()
    expect(preference?.marked_unread).toBe(false)
  })

  it('should give a thread’s messages no receipt, and refuse one from someone who left the room', async () => {
    const app = createTestApp(testDatabase)
    const { ownerActor, room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    await addDevice(jane.userId)
    const root = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id })
    const reply = await postTestMessage(testDatabase.db, sam, { roomId: room.id, threadId: root.id })
    const sent = await pushFor(reply.id)
    expect(sent.length).toBeGreaterThan(0)
    expect(sent.every((notification) => notification.seq === undefined)).toBe(true)

    await run((trx) => leaveRoom(trx, jane, { roomId: room.id }))
    const before = await cursorOf(jane.userId, room.id)
    const receipt = signPushReceipt(TEST_SECRET_KEY, { userId: jane.userId, roomId: room.id, seq: root.seq })
    const response = await app.request('POST', '/push/receipts', {
      body: { userId: jane.userId, roomId: room.id, seq: root.seq, receipt, read: true },
    })
    expect(response.status).toBe(403)
    expect(await cursorOf(jane.userId, room.id)).toEqual(before)
  })
})
