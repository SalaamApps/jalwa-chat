import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { describe, expect, it } from 'vitest'

import createTestDevice, { patch, put, remove } from '../../../harness/crudEntries.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString()

const setUp = async () => {
  const context = await setUpRoomWithMembers(testDatabase.db)
  const janeDevice = createTestDevice(testDatabase, context.jane)
  const samDevice = createTestDevice(testDatabase, context.sam)
  const ownerDevice = createTestDevice(testDatabase, context.ownerActor)
  const messageId = crypto.randomUUID()
  await janeDevice.send([
    put('message', messageId, {
      room_id: context.room.id,
      content: 'Lunch?',
      client_created_at: new Date().toISOString(),
    }),
  ])
  return { ...context, janeDevice, samDevice, ownerDevice, messageId }
}

describe('reaction uploads', () => {
  it('should keep a reaction set again since a delete a device made offline', async () => {
    const { sam, samDevice, messageId } = await setUp()
    const tabletDevice = createTestDevice(testDatabase, sam)
    const id = makeKeyedId('message_reaction', messageId, sam.userId)
    const read = () =>
      testDatabase.db.selectFrom('sync.message_reaction').select('emoji').where('id', '=', id).executeTakeFirst()

    await tabletDevice.send([put('message_reaction', id, { message_id: messageId, emoji: '👍', reacted_at: ago(10) })])
    await samDevice.send([{ ...remove('message_reaction', id), data: { deleted_at: ago(60) } }])
    expect((await read())?.emoji).toBe('👍')

    await samDevice.send([{ ...remove('message_reaction', id), data: { deleted_at: ago(1) } }])
    expect(await read()).toBeUndefined()
  })

  it('should set with a PUT, change with a PATCH that names only the emoji, and remove with a DELETE', async () => {
    const { sam, samDevice, messageId } = await setUp()
    const id = makeKeyedId('message_reaction', messageId, sam.userId)
    const read = () =>
      testDatabase.db.selectFrom('sync.message_reaction').select('emoji').where('id', '=', id).executeTakeFirst()

    await samDevice.send([put('message_reaction', id, { message_id: messageId, emoji: '👍', reacted_at: ago(30) })])
    expect((await read())?.emoji).toBe('👍')

    await samDevice.send([patch('message_reaction', id, { emoji: '🎉', reacted_at: ago(20) })])
    expect((await read())?.emoji).toBe('🎉')

    // The same emoji again changes only the time
    expect(await samDevice.send([patch('message_reaction', id, { reacted_at: ago(10) })])).toEqual({
      applied: 1,
      rejected: 0,
      parked: 0,
    })
    expect((await read())?.emoji).toBe('🎉')

    await samDevice.send([remove('message_reaction', id)])
    expect(await read()).toBeUndefined()
  })

  it('should keep the newer reaction when an older one from an offline device arrives later', async () => {
    const { sam, samDevice, messageId } = await setUp()
    const id = makeKeyedId('message_reaction', messageId, sam.userId)

    await samDevice.send([put('message_reaction', id, { message_id: messageId, emoji: '❤️', reacted_at: ago(10) })])
    await samDevice.send([put('message_reaction', id, { message_id: messageId, emoji: '👎', reacted_at: ago(600) })])

    const row = await testDatabase.db
      .selectFrom('sync.message_reaction')
      .select('emoji')
      .where('id', '=', id)
      .executeTakeFirst()
    expect(row?.emoji).toBe('❤️')
  })

  it('should reject a reaction whose id is not made from the message and the person, and one that is not an emoji', async () => {
    const { sam, samDevice, messageId } = await setUp()

    await samDevice.send(
      [put('message_reaction', crypto.randomUUID(), { message_id: messageId, emoji: '👍', reacted_at: ago(1) })],
      [
        put('message_reaction', makeKeyedId('message_reaction', messageId, sam.userId), {
          message_id: messageId,
          emoji: 'lol',
          reacted_at: ago(1),
        }),
      ],
    )

    expect((await samDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual([
      'invalid_id',
      'invalid_emoji',
    ])
  })

  it('should treat removing a reaction that is not there as applied', async () => {
    const { sam, samDevice, messageId } = await setUp()

    const result = await samDevice.send([
      remove('message_reaction', makeKeyedId('message_reaction', messageId, sam.userId)),
    ])

    expect(result).toEqual({ applied: 1, rejected: 0, parked: 0 })
  })
})

describe('poll and vote uploads', () => {
  const OPTIONS = [
    { id: 'pizza', text: 'Pizza' },
    { id: 'salad', text: 'Salad' },
  ]

  it('should run a poll from the author device and votes from another', async () => {
    const { sam, janeDevice, samDevice, messageId } = await setUp()
    const pollId = crypto.randomUUID()
    const voteId = makeKeyedId('poll_vote', pollId, sam.userId)
    const readVote = () =>
      testDatabase.db.selectFrom('sync.poll_vote').select('option_ids').where('id', '=', voteId).executeTakeFirst()

    await janeDevice.send([
      put('poll', pollId, { message_id: messageId, question: 'Which?', options: OPTIONS, allows_multiple: false }),
    ])
    await samDevice.send([put('poll_vote', voteId, { poll_id: pollId, option_ids: ['pizza'], voted_at: ago(30) })])
    expect((await readVote())?.option_ids).toEqual(['pizza'])

    await samDevice.send([patch('poll_vote', voteId, { option_ids: ['salad'], voted_at: ago(20) })])
    expect((await readVote())?.option_ids).toEqual(['salad'])

    // The same choice again changes only the time, so the PATCH names nothing else
    expect(await samDevice.send([patch('poll_vote', voteId, { voted_at: ago(10) })])).toEqual({
      applied: 1,
      rejected: 0,
      parked: 0,
    })
    expect((await readVote())?.option_ids).toEqual(['salad'])

    await samDevice.send([remove('poll_vote', voteId)])
    expect(await readVote()).toBeUndefined()
  })

  it('should take a poll that asks chosen people to vote from someone who may set a task, and no one else', async () => {
    const { janeDevice, ownerDevice, sam, room, messageId } = await setUp()
    const asking = (pollMessageId: string) =>
      put('poll', crypto.randomUUID(), {
        message_id: pollMessageId,
        question: 'Which?',
        options: OPTIONS,
        asks_votes: true,
        chosen_user_ids: [sam.userId],
      })

    await janeDevice.send([asking(messageId)])
    expect((await janeDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual(['forbidden'])

    const ownerMessageId = crypto.randomUUID()
    const poll = asking(ownerMessageId)
    await ownerDevice.send([
      put('message', ownerMessageId, { room_id: room.id, content: '', client_created_at: new Date().toISOString() }),
      poll,
    ])
    const recipients = await testDatabase.db
      .selectFrom('sync.poll_recipient')
      .select('user_id')
      .where('poll_id', '=', poll.id)
      .execute()
    expect(recipients).toEqual([{ user_id: sam.userId }])
  })

  it('should take a poll from an older app, with neither field, as one that asks nobody', async () => {
    const { janeDevice, messageId } = await setUp()
    const pollId = crypto.randomUUID()

    await janeDevice.send([put('poll', pollId, { message_id: messageId, question: 'Which?', options: OPTIONS })])

    const poll = await testDatabase.db
      .selectFrom('sync.poll')
      .select(['asks_votes', 'chosen_user_ids'])
      .where('id', '=', pollId)
      .executeTakeFirstOrThrow()
    expect(poll).toEqual({ asks_votes: false, chosen_user_ids: null })
    const job = await testDatabase.db
      .selectFrom('app.job')
      .select('id')
      .where('key', '=', `remind_poll_vote:${pollId}`)
      .executeTakeFirst()
    expect(job).toBeUndefined()
  })

  it('should close a poll with a PATCH of closed_at, and reject votes after', async () => {
    const { sam, janeDevice, samDevice, messageId } = await setUp()
    const pollId = crypto.randomUUID()
    await janeDevice.send([put('poll', pollId, { message_id: messageId, question: 'Which?', options: OPTIONS })])

    await janeDevice.send([patch('poll', pollId, { closed_at: new Date().toISOString() })])
    await samDevice.send([
      put('poll_vote', makeKeyedId('poll_vote', pollId, sam.userId), {
        poll_id: pollId,
        option_ids: ['pizza'],
        voted_at: ago(1),
      }),
    ])

    const poll = await testDatabase.db
      .selectFrom('sync.poll')
      .select('closed_at')
      .where('id', '=', pollId)
      .executeTakeFirstOrThrow()
    expect(poll.closed_at).toBeInstanceOf(Date)
    expect((await samDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual(['poll_closed'])
  })

  it('should reject any other change to a poll', async () => {
    const { janeDevice, messageId } = await setUp()
    const pollId = crypto.randomUUID()
    await janeDevice.send([put('poll', pollId, { message_id: messageId, question: 'Which?', options: OPTIONS })])

    await janeDevice.send([patch('poll', pollId, { question: 'Changed?' })])

    expect((await janeDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual(['not_allowed'])
  })

  it('should reject a vote for an option the poll does not have', async () => {
    const { sam, janeDevice, samDevice, messageId } = await setUp()
    const pollId = crypto.randomUUID()
    await janeDevice.send([put('poll', pollId, { message_id: messageId, question: 'Which?', options: OPTIONS })])

    await samDevice.send([
      put('poll_vote', makeKeyedId('poll_vote', pollId, sam.userId), {
        poll_id: pollId,
        option_ids: ['burger'],
        voted_at: ago(1),
      }),
    ])

    expect((await samDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual(['invalid_vote'])
  })
})

describe('pin uploads', () => {
  it('should let an admin pin with a PUT and unpin with a DELETE, and refuse a member', async () => {
    const { ownerDevice, samDevice, messageId } = await setUp()
    const pinId = makeKeyedId('message_pin', messageId)
    const readPin = () =>
      testDatabase.db.selectFrom('sync.message_pin').select('id').where('id', '=', pinId).executeTakeFirst()

    await samDevice.send([put('message_pin', pinId, { message_id: messageId })])
    expect((await samDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual(['forbidden'])

    await ownerDevice.send([put('message_pin', pinId, { message_id: messageId })])
    expect(await readPin()).toBeDefined()

    await ownerDevice.send([remove('message_pin', pinId)])
    expect(await readPin()).toBeUndefined()
  })
})

describe('event uploads', () => {
  it('should add an event with its message, let its author move and cancel it, and refuse anyone else', async () => {
    const { room, janeDevice, samDevice, messageId: textMessageId } = await setUp()
    const eventId = crypto.randomUUID()
    const messageId = crypto.randomUUID()
    const startsAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString()
    const readEvent = () =>
      testDatabase.db.selectFrom('sync.calendar_event').selectAll().where('id', '=', eventId).executeTakeFirstOrThrow()

    // One with text of its own can't take an event
    await janeDevice.send([
      put('calendar_event', crypto.randomUUID(), {
        message_id: textMessageId,
        title: 'Lunch',
        starts_at: startsAt,
        reminder_minutes: [],
      }),
    ])
    expect((await janeDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual(['invalid_event'])

    await janeDevice.send([
      put('message', messageId, { room_id: room.id, content: '', client_created_at: new Date().toISOString() }),
      put('calendar_event', eventId, {
        message_id: messageId,
        title: 'Parents’ evening',
        starts_at: startsAt,
        reminder_minutes: [24 * 60, 60],
        reminds_everyone: true,
      }),
    ])
    expect(await readEvent()).toMatchObject({ title: 'Parents’ evening', reminder_minutes: [24 * 60, 60] })

    await janeDevice.send([patch('calendar_event', eventId, { location: 'Main hall', reminder_minutes: [10] })])
    await samDevice.send([patch('calendar_event', eventId, { cancelled_at: new Date().toISOString() })])
    expect(await readEvent()).toMatchObject({ location: 'Main hall', reminder_minutes: [10], cancelled_at: null })
    expect((await samDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual(['forbidden'])

    await janeDevice.send([patch('calendar_event', eventId, { cancelled_at: new Date().toISOString() })])
    expect((await readEvent()).cancelled_at).toBeInstanceOf(Date)
  })

  it('should refuse a reminder the apps don’t offer', async () => {
    const { janeDevice, messageId } = await setUp()

    await janeDevice.send([
      put('calendar_event', crypto.randomUUID(), {
        message_id: messageId,
        title: 'Trip',
        starts_at: new Date().toISOString(),
        reminder_minutes: [7],
      }),
    ])

    expect(await janeDevice.readRejections()).toHaveLength(1)
  })
})
