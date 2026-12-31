import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { PushKind } from '@jalwa/shared/pushes'
import { sql, type Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import castVote from '../../../../src/domains/polls/castVote.ts'
import closePoll from '../../../../src/domains/polls/closePoll.ts'
import createPoll, { type CreatePoll } from '../../../../src/domains/polls/createPoll.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import addRoomMembers from '../../../../src/domains/rooms/addRoomMembers.ts'
import removeRoomMember from '../../../../src/domains/rooms/removeRoomMember.ts'
import setRoomAdmin from '../../../../src/domains/rooms/setRoomAdmin.ts'
import remindPollVoteJob from '../../../../src/jobs/kinds/remindPollVoteJob.ts'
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

const HOUR_MS = 60 * 60 * 1000
const fromNow = (hours: number) => new Date(Date.now() + hours * HOUR_MS)

const OPTIONS = [
  { id: 'monday', text: 'Monday' },
  { id: 'friday', text: 'Friday' },
]

const readRecipientIds = async (pollId: string) => {
  const rows = await testDatabase.db
    .selectFrom('sync.poll_recipient')
    .select('user_id')
    .where('poll_id', '=', pollId)
    .execute()
  return rows.map((row) => row.user_id).toSorted()
}

const reminderJobOf = (pollId: string) =>
  testDatabase.db
    .selectFrom('app.job')
    .select('due_at')
    .where('key', '=', `remind_poll_vote:${pollId}`)
    .executeTakeFirst()

const runReminder = async (pollId: string) => {
  const { push, sent } = createRecordingPushSender()
  const context = { db: testDatabase.db, mailer: createRecordingMailer(), storage: createTestStorage(), push }
  await remindPollVoteJob.run(context, { pollId })
  return sent
}

// As if the poll was sent long enough ago that its reminder is due now
const sentADayAgo = (pollId: string) =>
  sql`UPDATE sync.poll SET created_at = ${fromNow(-24)} WHERE id = ${pollId}`.execute(testDatabase.db)

const setUp = async () => {
  const room = await setUpRoomWithMembers(testDatabase.db)
  const ask = async (actor: Actor, poll: Partial<CreatePoll> = {}) => {
    const message = await postTestMessage(testDatabase.db, actor, { roomId: room.room.id, content: '' })
    return run((trx) =>
      createPoll(trx, actor, {
        id: crypto.randomUUID(),
        messageId: message.id,
        question: 'Which day?',
        options: OPTIONS,
        allowsMultiple: false,
        asksVotes: true,
        ...poll,
      }),
    )
  }
  const vote = (actor: Actor, pollId: string) =>
    run((trx) =>
      castVote(trx, actor, {
        id: makeKeyedId('poll_vote', pollId, actor.userId),
        pollId,
        optionIds: ['monday'],
        votedAt: new Date(),
      }),
    )
  return { ...room, ask, vote }
}

describe('createPoll asking for votes', () => {
  it('should ask everyone in the room but its sender and the room’s admins', async () => {
    const { ownerActor, jane, sam, room, ask } = await setUp()

    const poll = await ask(ownerActor)

    expect(await readRecipientIds(poll.id)).toEqual([jane.userId, sam.userId].toSorted())
    expect(poll.asks_votes).toBe(true)

    await run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: sam.userId, admin: true }))
    expect(await readRecipientIds(poll.id)).toEqual([jane.userId])
  })

  it('should refuse a member asking the room to vote, as only those who may set a task may ask', async () => {
    const { jane, ask } = await setUp()

    await expect(ask(jane)).rejects.toBeInstanceOf(ForbiddenError)
    expect((await ask(jane, { asksVotes: false })).asks_votes).toBe(false)
  })

  it('should ask only the people chosen, of those in the room, its sender too when chosen', async () => {
    const { ownerActor, jane, olly, ask } = await setUp()

    const poll = await ask(ownerActor, { chosenUserIds: [jane.userId, olly.userId, jane.userId] })
    const withSender = await ask(ownerActor, { chosenUserIds: [jane.userId, ownerActor.userId] })

    expect(poll.chosen_user_ids).toEqual([jane.userId, olly.userId])
    expect(await readRecipientIds(poll.id)).toEqual([jane.userId])
    expect(await readRecipientIds(withSender.id)).toEqual([jane.userId, ownerActor.userId].toSorted())
  })

  it('should ask nobody, and schedule no reminder, for a poll that doesn’t ask', async () => {
    const { ownerActor, ask } = await setUp()

    const poll = await ask(ownerActor, { asksVotes: false, chosenUserIds: [crypto.randomUUID()] })

    expect(poll.chosen_user_ids).toBeNull()
    expect(await readRecipientIds(poll.id)).toEqual([])
    expect(await reminderJobOf(poll.id)).toBeUndefined()
  })

  it('should follow who is in the room while the poll is open, and stop once it closes', async () => {
    const { ownerActor, jane, sam, olly, room, ask } = await setUp()
    const poll = await ask(ownerActor)

    await run((trx) => addRoomMembers(trx, ownerActor, { roomId: room.id, userIds: [olly.userId] }))
    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: sam.userId }))
    expect(await readRecipientIds(poll.id)).toEqual([jane.userId, olly.userId].toSorted())

    await run((trx) => closePoll(trx, ownerActor, { pollId: poll.id }))
    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: jane.userId }))
    expect(await readRecipientIds(poll.id)).toEqual([jane.userId, olly.userId].toSorted())
  })
})

describe('remindPollVoteJob', () => {
  it('should remind only those asked who haven’t voted, then wait for the next', async () => {
    const { ownerActor, jane, sam, olly, ask, vote } = await setUp()
    const janeDevice = await addTestDevice(testDatabase.db, jane.userId)
    await Promise.all([sam, olly, ownerActor].map((actor) => addTestDevice(testDatabase.db, actor.userId)))
    const poll = await ask(ownerActor, { closesAt: fromNow(24) })
    expect((await reminderJobOf(poll.id))?.due_at.getTime()).toBeGreaterThan(fromNow(21).getTime())
    await sentADayAgo(poll.id)
    await vote(sam, poll.id)

    const sent = await runReminder(poll.id)

    expect(sent.map((push) => push.token)).toEqual([janeDevice.token])
    expect(sent[0]).toMatchObject({ kind: PushKind.vote, messageId: poll.message_id })
    expect((await reminderJobOf(poll.id))?.due_at.getTime()).toBeGreaterThan(fromNow(21).getTime())
  })

  it('should send nothing for a closed poll', async () => {
    const { ownerActor, jane, ask } = await setUp()
    await addTestDevice(testDatabase.db, jane.userId)
    const poll = await ask(ownerActor)
    await sentADayAgo(poll.id)

    await run((trx) => closePoll(trx, ownerActor, { pollId: poll.id }))

    expect(await runReminder(poll.id)).toEqual([])
  })
})
