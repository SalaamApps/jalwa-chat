import { DevicePlatform } from '@jalwa/shared/devices'
import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { NotificationLevel } from '@jalwa/shared/preferences'
import { PushKind } from '@jalwa/shared/pushes'
import { RoomHistory } from '@jalwa/shared/rooms'
import { WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import { signPushReceipt } from '../../../../src/domains/push/pushReceipt.ts'
import setWorkspaceRole from '../../../../src/domains/members/setWorkspaceRole.ts'
import { makeReadCursorId } from '../../../../src/domains/reading/setReadCursor.ts'
import addRoomMembers from '../../../../src/domains/rooms/addRoomMembers.ts'
import leaveRoom from '../../../../src/domains/rooms/leaveRoom.ts'
import openSupportConversation from '../../../../src/domains/support/openSupportConversation.ts'
import createTodo from '../../../../src/domains/todos/createTodo.ts'
import setSupportPushes from '../../../../src/domains/workspaces/setSupportPushes.ts'
import pushMessageJob from '../../../../src/jobs/kinds/pushMessageJob.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import createRecordingMailer from '../../../harness/createRecordingMailer.ts'
import createRecordingPushSender from '../../../harness/createRecordingPushSender.ts'
import createTestApp from '../../../harness/createTestApp.ts'
import createTestStorage from '../../../harness/createTestStorage.ts'
import addTestDevice from '../../../harness/factories/addTestDevice.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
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
  it('should push to members who can read the message, without its text', async () => {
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
    const pushed = sent.find((notification) => notification.userId === jane.userId)
    expect(pushed).toEqual({
      platform: DevicePlatform.ios,
      token: janeDevice.token,
      userId: jane.userId,
      roomId: room.id,
      messageId: message.id,
      kind: PushKind.message,
      important: false,
    })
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

  it('should push a support message only to the admins with its pushes on, and to all once none of those is left', async () => {
    const { organisation, ownerActor, workspace, jane } = await setUpRoomWithMembers(testDatabase.db)
    const ali = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })
    const [ownerDevice, aliDevice] = await Promise.all([addDevice(ownerActor.userId), addDevice(ali.userId)])
    const support = await run((trx) => openSupportConversation(trx, jane, { workspaceId: workspace.id }))
    const currentJane = await loadActor(testDatabase.db, jane.userId)
    await run((trx) =>
      setSupportPushes(trx, ownerActor, { workspaceId: workspace.id, userId: ownerActor.userId, on: false }),
    )

    const first = await postTestMessage(testDatabase.db, currentJane, { roomId: support.id, content: 'Help' })
    expect((await pushFor(first.id)).map((notification) => notification.token)).toEqual([aliDevice.token])

    // The only admin with them on steps down
    await run((trx) =>
      setWorkspaceRole(trx, ownerActor, { workspaceId: workspace.id, userId: ali.userId, role: WorkspaceRole.member }),
    )
    const second = await postTestMessage(testDatabase.db, currentJane, { roomId: support.id, content: 'Anyone?' })
    expect((await pushFor(second.id)).map((notification) => notification.token)).toEqual([ownerDevice.token])
  })

  it('should push a support message to an admin with its pushes off only when it names them', async () => {
    const { organisation, ownerActor, workspace, jane } = await setUpRoomWithMembers(testDatabase.db)
    const ali = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })
    const [ownerDevice, aliDevice] = await Promise.all([addDevice(ownerActor.userId), addDevice(ali.userId)])
    const support = await run((trx) => openSupportConversation(trx, jane, { workspaceId: workspace.id }))
    const currentJane = await loadActor(testDatabase.db, jane.userId)
    await run((trx) =>
      setSupportPushes(trx, ownerActor, { workspaceId: workspace.id, userId: ownerActor.userId, on: false }),
    )

    const named = await postTestMessage(testDatabase.db, currentJane, {
      roomId: support.id,
      content: `<@${ownerActor.userId}> can you help?`,
    })
    const unnamed = await postTestMessage(testDatabase.db, currentJane, { roomId: support.id, content: 'Anyone?' })

    expect((await pushFor(named.id)).map((notification) => notification.token).toSorted()).toEqual(
      [ownerDevice.token, aliDevice.token].toSorted(),
    )
    expect((await pushFor(unnamed.id)).map((notification) => notification.token)).toEqual([aliDevice.token])
  })

  it('should not count an admin answering as someone told, so the other admins with pushes off still aren’t', async () => {
    const { organisation, ownerActor, workspace, jane } = await setUpRoomWithMembers(testDatabase.db)
    const ali = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })
    await Promise.all([addDevice(ownerActor.userId), addDevice(ali.userId)])
    const support = await run((trx) => openSupportConversation(trx, jane, { workspaceId: workspace.id }))
    await run((trx) =>
      setSupportPushes(trx, ownerActor, { workspaceId: workspace.id, userId: ownerActor.userId, on: false }),
    )
    const currentAli = await loadActor(testDatabase.db, ali.userId)

    const answer = await postTestMessage(testDatabase.db, currentAli, { roomId: support.id, content: 'On it' })

    expect(await pushFor(answer.id)).toEqual([])
  })
})

describe('push receipts', () => {
  const cursorOf = (userId: string, roomId: string) =>
    testDatabase.db
      .selectFrom('sync.read_cursor')
      .select(['read_seq', 'received_seq'])
      .where('id', '=', makeReadCursorId(userId, roomId, null, null))
      .executeTakeFirst()

  // As the person's phone posts it, signed in on an install of its own
  const postReceipt = async (
    { userId, messageId }: { userId: string; messageId: string },
    body: Record<string, unknown> = {},
  ) => {
    const { installId } = await addDevice(userId)
    return createTestApp(testDatabase).request('POST', '/push/receipts', {
      body: {
        userId,
        installId,
        messageId,
        kind: PushKind.message,
        receipt: signPushReceipt(TEST_SECRET_KEY, { userId, messageId }),
        ...body,
      },
    })
  }

  it('should take a push as received or read with its receipt, and refuse it for anything else', async () => {
    const { ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Hello' })
    const other = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Other' })
    const push = { userId: jane.userId, messageId: message.id }

    const before = await cursorOf(jane.userId, room.id)
    expect((await postReceipt(push, { messageId: other.id })).status).toBe(401)
    expect((await postReceipt(push, { userId: ownerActor.userId })).status).toBe(401)
    expect(await cursorOf(jane.userId, room.id)).toEqual(before)

    expect((await postReceipt(push)).status).toBe(200)
    expect(await cursorOf(jane.userId, room.id)).toEqual({ read_seq: before?.read_seq ?? 0, received_seq: message.seq })
    await setPreference('sync.room_preference', {
      id: makeKeyedId('room_preference', jane.userId, room.id),
      user_id: jane.userId,
      room_id: room.id,
      marked_unread: true,
      updated_at: new Date(Date.now() - 1000),
    })
    expect((await postReceipt(push, { read: true })).status).toBe(204)
    expect(await cursorOf(jane.userId, room.id)).toEqual({ read_seq: message.seq, received_seq: message.seq })
    const preference = await testDatabase.db
      .selectFrom('sync.room_preference')
      .select('marked_unread')
      .where('id', '=', makeKeyedId('room_preference', jane.userId, room.id))
      .executeTakeFirst()
    expect(preference?.marked_unread).toBe(false)
  })

  it('should refuse a receipt from anywhere but an install the person is signed in on', async () => {
    const { ownerActor, room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Secret plans' })
    const push = { userId: jane.userId, messageId: message.id }
    const samDevice = await addDevice(sam.userId)
    const signedOut = await addDevice(jane.userId)
    await testDatabase.db
      .updateTable('app.session')
      .set({ revoked_at: new Date() })
      .where('id', '=', signedOut.sessionId)
      .execute()

    // Apple and Google have the receipt, and no install's id
    expect((await postReceipt(push, { installId: crypto.randomUUID() })).status).toBe(401)
    expect((await postReceipt(push, { installId: samDevice.installId })).status).toBe(401)
    expect((await postReceipt(push, { installId: signedOut.installId })).status).toBe(401)
  })

  it('should answer the text to show, with the room, the sender and what a reminder is for', async () => {
    const { ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const message = await postTestMessage(testDatabase.db, ownerActor, {
      roomId: room.id,
      content: `*Hello* <@${jane.userId}>`,
    })
    const push = { userId: jane.userId, messageId: message.id }
    const textOf = async (kind: PushKind) =>
      (await (await postReceipt(push, { kind })).json()) as { title: string; body: string }

    const { title, body } = await textOf(PushKind.message)
    expect(title).toBe(room.name)
    expect(body).toMatch(/^.+: Hello @.+$/)
    expect(body).not.toContain('<@')
    expect((await textOf(PushKind.reminder)).title).toBe(`Reminder: ${room.name}`)
    expect((await textOf(PushKind.due)).title).toBe(`Due tomorrow: ${room.name}`)
    expect((await textOf(PushKind.overdue)).title).toBe(`Overdue: ${room.name}`)
  })

  it('should answer a long message in full, and cut a very long one short without breaking an emoji', async () => {
    const { ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const bodyOf = async (content: string) => {
      const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content })
      const response = await postReceipt({ userId: jane.userId, messageId: message.id })
      return ((await response.json()) as { body: string }).body
    }

    const announcement = 'Trip letters are due back on Friday. '.repeat(15).trim()
    expect(await bodyOf(announcement)).toMatch(new RegExp(`: ${announcement}$`))

    // A family is one emoji made of several, which must stay whole
    const cut = await bodyOf('👨‍👩‍👧'.repeat(1200))
    expect(cut).toMatch(/👨‍👩‍👧…$/)
    expect([...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(cut)]).toHaveLength(1000)
  })

  it('should answer an admin with a support message’s text, without their joining it', async () => {
    const { ownerActor, workspace, jane } = await setUpRoomWithMembers(testDatabase.db)
    const support = await run((trx) => openSupportConversation(trx, jane, { workspaceId: workspace.id }))
    const currentJane = await loadActor(testDatabase.db, jane.userId)
    const message = await postTestMessage(testDatabase.db, currentJane, { roomId: support.id, content: 'Help' })

    const response = await postReceipt({ userId: ownerActor.userId, messageId: message.id })

    expect(await response.json()).toMatchObject({ body: expect.stringContaining('Help') as string })
  })

  it('should answer a thread message’s text and move no cursor', async () => {
    const { ownerActor, room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const root = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id })
    const reply = await postTestMessage(testDatabase.db, sam, { roomId: room.id, threadId: root.id, content: 'Me too' })
    const before = await cursorOf(jane.userId, room.id)

    const response = await postReceipt({ userId: jane.userId, messageId: reply.id })

    expect(await response.json()).toMatchObject({ body: expect.stringContaining('Me too') as string })
    expect((await postReceipt({ userId: jane.userId, messageId: reply.id }, { read: true })).status).toBe(204)
    expect(await cursorOf(jane.userId, room.id)).toEqual(before)
  })

  it('should answer no text for a message deleted since, or one the person can’t read', async () => {
    const { ownerActor, room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Secret plans' })
    const todoId = crypto.randomUUID()
    await run((trx) => createTodo(trx, ownerActor, { id: todoId, messageId: message.id, dueAt: null }))
    const handIn = await postTestMessage(testDatabase.db, sam, {
      roomId: room.id,
      threadId: message.id,
      threadUserId: sam.userId,
      content: 'My homework',
    })

    expect((await postReceipt({ userId: sam.userId, messageId: handIn.id })).status).toBe(200)
    expect((await postReceipt({ userId: jane.userId, messageId: handIn.id })).status).toBe(204)

    await testDatabase.db
      .updateTable('sync.message')
      .set({ deleted_at: new Date() })
      .where('id', '=', message.id)
      .execute()
    expect((await postReceipt({ userId: jane.userId, messageId: message.id })).status).toBe(204)
  })

  it('should answer no text from before someone added from when they joined', async () => {
    const { ownerActor, room, jane, olly } = await setUpRoomWithMembers(testDatabase.db)
    const before = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'Before' })
    await run((trx) =>
      addRoomMembers(trx, ownerActor, { roomId: room.id, userIds: [olly.userId], history: RoomHistory.fromJoining }),
    )
    const after = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'After' })

    expect((await postReceipt({ userId: olly.userId, messageId: before.id })).status).toBe(204)
    expect((await postReceipt({ userId: olly.userId, messageId: after.id })).status).toBe(200)
  })

  it('should refuse a receipt from someone who left the room', async () => {
    const { ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id })
    await run((trx) => leaveRoom(trx, jane, { roomId: room.id }))
    const before = await cursorOf(jane.userId, room.id)

    expect((await postReceipt({ userId: jane.userId, messageId: message.id }, { read: true })).status).toBe(403)
    expect(await cursorOf(jane.userId, room.id)).toEqual(before)
  })
})
