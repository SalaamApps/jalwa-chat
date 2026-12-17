import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { PushKind } from '@jalwa/shared/pushes'
import { RoomPostPermission } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import createCalendarEvent, {
  type CreateCalendarEvent,
} from '../../../../src/domains/calendarEvents/createCalendarEvent.ts'
import updateCalendarEvent from '../../../../src/domains/calendarEvents/updateCalendarEvent.ts'
import createPoll from '../../../../src/domains/polls/createPoll.ts'
import deleteMessage from '../../../../src/domains/messages/deleteMessage.ts'
import setRoomPreference from '../../../../src/domains/preferences/setRoomPreference.ts'
import renderPushText from '../../../../src/domains/push/renderPushText.ts'
import setBlockedWords from '../../../../src/domains/safety/setBlockedWords.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import InvalidCalendarEventError from '../../../../src/errors/InvalidCalendarEventError.ts'
import remindCalendarEventJob from '../../../../src/jobs/kinds/remindCalendarEventJob.ts'
import createRecordingMailer from '../../../harness/createRecordingMailer.ts'
import createRecordingPushSender from '../../../harness/createRecordingPushSender.ts'
import createTestStorage from '../../../harness/createTestStorage.ts'
import addTestDevice from '../../../harness/factories/addTestDevice.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
  testDatabase.db.transaction().execute(action)

const MINUTE_MS = 60 * 1000
const fromNow = (minutes: number) => new Date(Date.now() + minutes * MINUTE_MS)

const runReminder = async (eventId: string) => {
  const { push, sent } = createRecordingPushSender()
  const context = { db: testDatabase.db, mailer: createRecordingMailer(), storage: createTestStorage(), push }
  await remindCalendarEventJob.run(context, { eventId })
  return sent
}

// As if the event was made an hour ago, so a reminder due now came after it
const madeAnHourAgo = (eventId: string) =>
  testDatabase.db
    .updateTable('sync.calendar_event')
    .set({ updated_at: fromNow(-60) })
    .where('id', '=', eventId)
    .execute()

const reminderJobOf = (eventId: string) =>
  testDatabase.db
    .selectFrom('app.job')
    .select(['payload', 'due_at'])
    .where('key', '=', `remind_calendar_event:${eventId}`)
    .executeTakeFirst()

const setUp = async () => {
  const room = await setUpRoomWithMembers(testDatabase.db)
  const message = await postTestMessage(testDatabase.db, room.jane, { roomId: room.room.id, content: '' })
  const post = (actor: Actor, event: Partial<CreateCalendarEvent> = {}) =>
    run((trx) =>
      createCalendarEvent(trx, actor, {
        id: crypto.randomUUID(),
        messageId: message.id,
        title: 'Staff meeting',
        startsAt: fromNow(24 * 60),
        reminderMinutes: [60],
        remindsEveryone: true,
        ...event,
      }),
    )
  return { ...room, message, post }
}

describe('createCalendarEvent', () => {
  it('should refuse one starting before its message was written, or on a message with a poll', async () => {
    const { jane, room, post } = await setUp()
    await expect(post(jane, { startsAt: fromNow(-1) })).rejects.toBeInstanceOf(InvalidCalendarEventError)

    const pollMessage = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: '' })
    await run((trx) =>
      createPoll(trx, jane, {
        id: crypto.randomUUID(),
        messageId: pollMessage.id,
        question: 'Which day?',
        options: [
          { id: 'monday', text: 'Monday' },
          { id: 'friday', text: 'Friday' },
        ],
        allowsMultiple: false,
      }),
    )
    await expect(post(jane, { messageId: pollMessage.id })).rejects.toBeInstanceOf(InvalidCalendarEventError)
  })

  it('should add an event to its author’s message, censored, and schedule its first reminder', async () => {
    const { organisation, ownerActor, jane, post } = await setUp()
    await run((trx) => setBlockedWords(trx, ownerActor, { organisationId: organisation.id, words: ['rude'] }))

    const event = await post(jane, {
      title: 'A rude meeting',
      location: ' Hall ',
      startsAt: fromNow(25 * 60),
      reminderMinutes: [24 * 60, 60],
    })

    expect(event).toMatchObject({ title: 'A **** meeting', location: 'Hall', author_user_id: jane.userId })
    const job = await reminderJobOf(event.id)
    expect(job?.payload).toEqual({ eventId: event.id })
    // The day-before reminder, an hour from now
    expect(Math.abs((job?.due_at.getTime() ?? 0) - fromNow(60).getTime())).toBeLessThan(MINUTE_MS)
  })

  it('should refuse one on someone else’s message, one that ends before it starts, and a reminder twice', async () => {
    const { sam, jane, post } = await setUp()

    await expect(post(sam)).rejects.toBeInstanceOf(ForbiddenError)
    await expect(post(jane, { startsAt: fromNow(60), endsAt: fromNow(30) })).rejects.toBeInstanceOf(
      InvalidCalendarEventError,
    )
    await expect(post(jane, { reminderMinutes: [60, 60] })).rejects.toBeInstanceOf(InvalidCalendarEventError)
  })

  it('should add the same event once when it is sent twice', async () => {
    const { jane, post } = await setUp()
    const id = crypto.randomUUID()

    await post(jane, { id })
    await post(jane, { id })

    expect(
      await testDatabase.db.selectFrom('sync.calendar_event').select('id').where('id', '=', id).execute(),
    ).toHaveLength(1)
  })
})

describe('remindCalendarEventJob', () => {
  it('should remind everyone in the room, its author and a muted member too, then wait for the next', async () => {
    const { ownerActor, jane, sam, room, post } = await setUp()
    const devices = await Promise.all(
      [jane, sam, ownerActor].map((actor) => addTestDevice(testDatabase.db, actor.userId)),
    )
    await run((trx) =>
      setRoomPreference(trx, sam, {
        id: makeKeyedId('room_preference', sam.userId, room.id),
        roomId: room.id,
        changes: { mutedUntil: fromNow(7 * 24 * 60) },
        updatedAt: new Date(),
      }),
    )
    const event = await post(jane, { startsAt: fromNow(60), reminderMinutes: [60, 10] })
    await madeAnHourAgo(event.id)

    const sent = await runReminder(event.id)

    expect(sent.map((push) => push.token).toSorted()).toEqual(devices.map((device) => device.token).toSorted())
    expect(sent[0]).toMatchObject({ kind: PushKind.event })
    expect((await reminderJobOf(event.id))?.due_at.getTime()).toBeGreaterThan(fromNow(45).getTime())
  })

  it('should leave out a muted member when the event reminds only those its messages notify', async () => {
    const { jane, sam, room, post } = await setUp()
    const janeDevice = await addTestDevice(testDatabase.db, jane.userId)
    await addTestDevice(testDatabase.db, sam.userId)
    await run((trx) =>
      setRoomPreference(trx, sam, {
        id: makeKeyedId('room_preference', sam.userId, room.id),
        roomId: room.id,
        changes: { mutedUntil: fromNow(7 * 24 * 60) },
        updatedAt: new Date(),
      }),
    )
    const event = await post(jane, { startsAt: fromNow(10), reminderMinutes: [10], remindsEveryone: false })
    await madeAnHourAgo(event.id)

    expect((await runReminder(event.id)).map((push) => push.token)).toEqual([janeDevice.token])
  })

  it('should send nothing for a cancelled event, or one whose message was deleted', async () => {
    const { jane, sam, message, post } = await setUp()
    await addTestDevice(testDatabase.db, sam.userId)
    const event = await post(jane, { startsAt: fromNow(10), reminderMinutes: [10] })

    await run((trx) => updateCalendarEvent(trx, jane, { eventId: event.id, changes: { cancelledAt: new Date() } }))
    expect(await runReminder(event.id)).toEqual([])

    await run((trx) => updateCalendarEvent(trx, jane, { eventId: event.id, changes: { cancelledAt: null } }))
    await madeAnHourAgo(event.id)
    await run((trx) => deleteMessage(trx, jane, { messageId: message.id }))
    expect(await runReminder(event.id)).toEqual([])
  })
})

describe('updateCalendarEvent', () => {
  it('should let its author move it, with the reminders following, and nobody else', async () => {
    const { jane, sam, post } = await setUp()
    const event = await post(jane, { startsAt: fromNow(3 * 60), reminderMinutes: [60] })

    await expect(
      run((trx) => updateCalendarEvent(trx, sam, { eventId: event.id, changes: { title: 'Mine now' } })),
    ).rejects.toBeInstanceOf(ForbiddenError)
    const moved = await run((trx) =>
      updateCalendarEvent(trx, jane, { eventId: event.id, changes: { startsAt: fromNow(90), location: 'Library' } }),
    )

    expect(moved).toMatchObject({ title: 'Staff meeting', location: 'Library' })
    // The job keeps the earlier of its times, then finds the right one when it runs
    expect((await reminderJobOf(event.id))?.due_at.getTime()).toBeLessThanOrEqual(fromNow(31).getTime())
    await expect(
      run((trx) => updateCalendarEvent(trx, jane, { eventId: event.id, changes: { endsAt: fromNow(30) } })),
    ).rejects.toBeInstanceOf(InvalidCalendarEventError)
    await expect(
      run((trx) => updateCalendarEvent(trx, jane, { eventId: event.id, changes: { startsAt: fromNow(-5) } })),
    ).rejects.toBeInstanceOf(InvalidCalendarEventError)
  })

  it('should refuse a change from its author once only admins may post in the room', async () => {
    const { jane, room, post } = await setUp()
    const event = await post(jane, { reminderMinutes: [60] })
    await testDatabase.db
      .updateTable('app.room')
      .set({ post_permission: RoomPostPermission.admins })
      .where('id', '=', room.id)
      .execute()

    await expect(
      run((trx) => updateCalendarEvent(trx, jane, { eventId: event.id, changes: { remindsEveryone: true } })),
    ).rejects.toBeInstanceOf(ForbiddenError)
  })
})

describe('renderPushText', () => {
  it('should say what an event is and when, in the workspace’s time zone', async () => {
    const { jane, message, room, post } = await setUp()
    await post(jane, { startsAt: new Date('2027-01-07T14:00:00Z') })
    const row = await testDatabase.db
      .selectFrom('sync.message')
      .selectAll()
      .where('id', '=', message.id)
      .executeTakeFirstOrThrow()

    expect((await renderPushText(testDatabase.db, row, room.name)).body).toMatch(
      /: Event: Staff meeting, Thu 7 Jan, 14:00$/,
    )
  })
})
