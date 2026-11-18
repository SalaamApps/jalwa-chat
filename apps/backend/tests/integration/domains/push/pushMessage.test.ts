import { DevicePlatform } from '@jalwa/shared/devices'
import { NotificationLevel } from '@jalwa/shared/preferences'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import registerDevice from '../../../../src/domains/devices/registerDevice.ts'
import openSupportConversation from '../../../../src/domains/support/openSupportConversation.ts'
import pushMessageJob from '../../../../src/jobs/kinds/pushMessageJob.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import createRecordingMailer from '../../../harness/createRecordingMailer.ts'
import createRecordingPushSender from '../../../harness/createRecordingPushSender.ts'
import createTestStorage from '../../../harness/createTestStorage.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
  testDatabase.db.transaction().execute(action)

const addDevice = async (userId: string, platform = DevicePlatform.ios) => {
  const session = await testDatabase.db
    .insertInto('app.session')
    .values({ user_id: userId, token_hash: crypto.randomUUID() })
    .returning('id')
    .executeTakeFirstOrThrow()
  const token = `token-${crypto.randomUUID()}`
  await run((trx) =>
    registerDevice(trx, {
      deviceId: crypto.randomUUID(),
      userId,
      sessionId: session.id,
      platform,
      appVersion: '1.0.0',
      timeZone: 'Europe/London',
      notificationsAllowed: true,
      pushToken: token,
    }),
  )
  return { token, sessionId: session.id }
}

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
      content: `Hello <@${jane.userId}>`,
    })
    const sent = await pushFor(message.id)

    expect(sent.map((notification) => notification.token).toSorted()).toEqual(
      [janeDevice.token, samDevice.token].toSorted(),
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
