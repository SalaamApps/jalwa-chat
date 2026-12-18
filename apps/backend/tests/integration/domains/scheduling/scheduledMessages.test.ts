import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import deleteAccount from '../../../../src/domains/accounts/deleteAccount.ts'
import removeRoomMember from '../../../../src/domains/rooms/removeRoomMember.ts'
import setBlockedWords from '../../../../src/domains/safety/setBlockedWords.ts'
import cancelScheduledMessage from '../../../../src/domains/scheduling/cancelScheduledMessage.ts'
import scheduleMessage from '../../../../src/domains/scheduling/scheduleMessage.ts'
import sendScheduledMessage from '../../../../src/domains/scheduling/sendScheduledMessage.ts'
import updateScheduledMessage from '../../../../src/domains/scheduling/updateScheduledMessage.ts'
import createTestDevice, { put } from '../../../harness/crudEntries.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import readAuditEvents from '../../../harness/readAuditEvents.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const MINUTE_MS = 60 * 1000

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const setUp = async () => {
  const context = await setUpRoomWithMembers(testDatabase.db)

  const schedule = (content = 'Trip money due tomorrow', sendAt = new Date(Date.now() - MINUTE_MS)) =>
    testDatabase.db
      .transaction()
      .execute((trx) =>
        scheduleMessage(trx, context.jane, { id: crypto.randomUUID(), roomId: context.room.id, content, sendAt }),
      )

  return { ...context, schedule }
}

const findMessage = (id: string) =>
  testDatabase.db.selectFrom('sync.message').selectAll().where('id', '=', id).executeTakeFirst()

const findScheduled = (id: string) =>
  testDatabase.db.selectFrom('sync.scheduled_message').select('id').where('id', '=', id).executeTakeFirst()

describe('scheduled messages', () => {
  it('should keep the message with a job due at its time', async () => {
    const { schedule } = await setUp()
    const sendAt = new Date(Date.now() + 60 * MINUTE_MS)

    const scheduled = await schedule('Later', sendAt)

    const job = await testDatabase.db
      .selectFrom('app.job')
      .select('due_at')
      .where('key', '=', `send_scheduled_message:${scheduled.id}`)
      .executeTakeFirstOrThrow()
    expect(job.due_at.getTime()).toBe(sendAt.getTime())
  })

  it('should censor the text when it is scheduled, so the original is never stored', async () => {
    const { organisation, ownerActor, schedule } = await setUp()
    await testDatabase.db
      .transaction()
      .execute((trx) => setBlockedWords(trx, ownerActor, { organisationId: organisation.id, words: ['darn'] }))

    const scheduled = await schedule('darn it')

    expect(scheduled.content).toBe('**** it')
  })

  it('should post it with its own id when it falls due, once however often the job runs', async () => {
    const { jane, schedule } = await setUp()
    const scheduled = await schedule()

    await sendScheduledMessage(testDatabase.db, scheduled.id)
    await sendScheduledMessage(testDatabase.db, scheduled.id)

    const message = await findMessage(scheduled.id)
    expect(message).toMatchObject({ author_user_id: jane.userId, content: 'Trip money due tomorrow' })
    expect(await findScheduled(scheduled.id)).toBeUndefined()
  })

  it('should wait again when it was moved to a later time', async () => {
    const { jane, schedule } = await setUp()
    const scheduled = await schedule()
    await testDatabase.db
      .transaction()
      .execute((trx) =>
        updateScheduledMessage(trx, jane, { id: scheduled.id, sendAt: new Date(Date.now() + 60 * MINUTE_MS) }),
      )

    await sendScheduledMessage(testDatabase.db, scheduled.id)

    expect(await findMessage(scheduled.id)).toBeUndefined()
    expect(await findScheduled(scheduled.id)).toBeDefined()
  })

  it('should send nothing once cancelled', async () => {
    const { jane, schedule } = await setUp()
    const scheduled = await schedule()

    await testDatabase.db.transaction().execute((trx) => cancelScheduledMessage(trx, jane, { id: scheduled.id }))
    await sendScheduledMessage(testDatabase.db, scheduled.id)

    expect(await findMessage(scheduled.id)).toBeUndefined()
  })

  it('should turn into a rejected write with its text when its author can no longer post there', async () => {
    const { ownerActor, room, jane, schedule } = await setUp()
    const scheduled = await schedule()
    await testDatabase.db
      .transaction()
      .execute((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: jane.userId }))

    await sendScheduledMessage(testDatabase.db, scheduled.id)

    expect(await findMessage(scheduled.id)).toBeUndefined()
    expect(await findScheduled(scheduled.id)).toBeUndefined()
    const rejection = await testDatabase.db
      .selectFrom('sync.write_rejection')
      .selectAll()
      .where('row_id', '=', scheduled.id)
      .executeTakeFirstOrThrow()
    expect(rejection).toMatchObject({ user_id: jane.userId, table_name: 'scheduled_message', reason_code: 'forbidden' })
    expect(rejection.content).toMatchObject({ content: 'Trip money due tomorrow' })
  })

  it('should log a new time, a cancel and a rejection, once each', async () => {
    const { ownerActor, room, jane, schedule } = await setUp()
    const moved = await schedule()
    const cancelled = await schedule()
    const rejected = await schedule()
    const sendAt = new Date(Date.now() + 60 * MINUTE_MS)

    await run((trx) => updateScheduledMessage(trx, jane, { id: moved.id, sendAt }))
    await run((trx) => updateScheduledMessage(trx, jane, { id: moved.id, sendAt, content: 'Trip money' }))
    await run((trx) => cancelScheduledMessage(trx, jane, { id: cancelled.id }))
    await run((trx) => cancelScheduledMessage(trx, jane, { id: cancelled.id }))
    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: jane.userId }))
    await sendScheduledMessage(testDatabase.db, rejected.id)

    expect(await readAuditEvents(testDatabase.db, moved.id)).toMatchObject([
      { action: 'scheduled_message.reschedule', actor_user_id: jane.userId, details: { to: sendAt.toISOString() } },
    ])
    expect(await readAuditEvents(testDatabase.db, cancelled.id)).toMatchObject([
      { action: 'scheduled_message.cancel', actor_user_id: jane.userId },
    ])
    expect(await readAuditEvents(testDatabase.db, rejected.id)).toMatchObject([
      {
        action: 'scheduled_message.reject',
        actor_user_id: null,
        details: { authorUserId: jane.userId, reasonCode: 'forbidden' },
      },
    ])
  })

  it('should still go out after the organisation has been read-only for longer than the grace', async () => {
    const { organisation, schedule } = await setUp()
    const scheduled = await schedule()
    await testDatabase.db
      .updateTable('app.organisation')
      .set({ read_only_at: new Date(Date.now() - 30 * 24 * 60 * MINUTE_MS) })
      .where('id', '=', organisation.id)
      .execute()

    await sendScheduledMessage(testDatabase.db, scheduled.id)

    expect(await findMessage(scheduled.id)).toBeDefined()
  })

  it('should remove scheduled messages with the account that wrote them', async () => {
    const { jane, schedule } = await setUp()
    const scheduled = await schedule('Call me', new Date(Date.now() + 60 * MINUTE_MS))

    await testDatabase.db.transaction().execute((trx) => deleteAccount(trx, jane))
    await sendScheduledMessage(testDatabase.db, scheduled.id)

    expect(await findScheduled(scheduled.id)).toBeUndefined()
    const rejections = await testDatabase.db
      .selectFrom('sync.write_rejection')
      .select('id')
      .where('user_id', '=', jane.userId)
      .execute()
    expect(rejections).toEqual([])
  })

  it('should take a scheduled message from a device upload', async () => {
    const { jane, room } = await setUp()
    const device = createTestDevice(testDatabase, jane)
    const id = crypto.randomUUID()

    const result = await device.send([
      put('scheduled_message', id, {
        room_id: room.id,
        content: 'Reminder',
        send_at: new Date(Date.now() + MINUTE_MS).toISOString(),
      }),
    ])

    expect(result).toEqual({ applied: 1, rejected: 0, parked: 0 })
    expect(await findScheduled(id)).toBeDefined()
  })
})
