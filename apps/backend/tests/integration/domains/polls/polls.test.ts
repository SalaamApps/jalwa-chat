import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import deleteMessage from '../../../../src/domains/messages/deleteMessage.ts'
import castVote from '../../../../src/domains/polls/castVote.ts'
import closePoll from '../../../../src/domains/polls/closePoll.ts'
import createPoll from '../../../../src/domains/polls/createPoll.ts'
import retractVote from '../../../../src/domains/polls/retractVote.ts'
import setBlockedWords from '../../../../src/domains/safety/setBlockedWords.ts'
import AlreadyExistsError from '../../../../src/errors/AlreadyExistsError.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import InvalidIdError from '../../../../src/errors/InvalidIdError.ts'
import InvalidPollError from '../../../../src/errors/InvalidPollError.ts'
import InvalidVoteError from '../../../../src/errors/InvalidVoteError.ts'
import ParentMissingError from '../../../../src/errors/ParentMissingError.ts'
import PollClosedError from '../../../../src/errors/PollClosedError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import readAuditEvents from '../../../harness/readAuditEvents.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const OPTIONS = [
  { id: 'a', text: 'Monday' },
  { id: 'b', text: 'Tuesday' },
  { id: 'c', text: 'Wednesday' },
]

const setUp = async ({ allowsMultiple = false, closesAt = null as Date | null } = {}) => {
  const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
  const addMember = () =>
    addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id })
  const [janeMember, samMember] = await Promise.all([addMember(), addMember()])
  const room = await createTestRoom(testDatabase.db, ownerActor, {
    workspaceId: workspace.id,
    memberUserIds: [janeMember.userId, samMember.userId],
  })
  const [jane, sam] = await Promise.all([
    loadActor(testDatabase.db, janeMember.userId),
    loadActor(testDatabase.db, samMember.userId),
  ])
  const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'When shall we meet?' })
  const poll = await run((trx) =>
    createPoll(trx, jane, {
      id: crypto.randomUUID(),
      messageId: message.id,
      question: 'Which day?',
      options: OPTIONS,
      allowsMultiple,
      closesAt,
    }),
  )
  const vote = (actor: Actor, optionIds: string[], votedAt = new Date()) =>
    run((trx) =>
      castVote(trx, actor, {
        id: makeKeyedId('poll_vote', poll.id, actor.userId),
        pollId: poll.id,
        optionIds,
        votedAt,
      }),
    )
  const readVotes = async () =>
    (
      await testDatabase.db
        .selectFrom('sync.poll_vote')
        .select(['user_id', 'option_ids'])
        .where('poll_id', '=', poll.id)
        .execute()
    ).map((row) => ({ userId: row.user_id, optionIds: row.option_ids }))
  return { organisation, ownerActor, room, message, poll, jane, sam, vote, readVotes }
}

describe('createPoll', () => {
  it('should add a poll to the author message, once even if sent twice', async () => {
    const { poll, message, jane } = await setUp()

    const again = await run((trx) =>
      createPoll(trx, jane, {
        id: poll.id,
        messageId: message.id,
        question: 'Which day?',
        options: OPTIONS,
        allowsMultiple: false,
      }),
    )

    expect(again.id).toBe(poll.id)
    expect(poll.options).toEqual(OPTIONS)
  })

  it('should refuse a second poll on the same message', async () => {
    const { message, jane } = await setUp()

    await expect(
      run((trx) =>
        createPoll(trx, jane, {
          id: crypto.randomUUID(),
          messageId: message.id,
          question: 'Again?',
          options: OPTIONS,
          allowsMultiple: false,
        }),
      ),
    ).rejects.toThrow(AlreadyExistsError)
  })

  it.each([
    ['one option', [{ id: 'a', text: 'Only' }]],
    [
      'repeated option ids',
      [
        { id: 'a', text: 'One' },
        { id: 'a', text: 'Two' },
      ],
    ],
    [
      'repeated option text',
      [
        { id: 'a', text: 'Same' },
        { id: 'b', text: 'same' },
      ],
    ],
    [
      'an empty option',
      [
        { id: 'a', text: 'One' },
        { id: 'b', text: '  ' },
      ],
    ],
  ])('should refuse a poll with %s', async (_name, options) => {
    const { room, jane } = await setUp()
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })

    await expect(
      run((trx) =>
        createPoll(trx, jane, {
          id: crypto.randomUUID(),
          messageId: message.id,
          question: 'Q?',
          options,
          allowsMultiple: false,
        }),
      ),
    ).rejects.toThrow(InvalidPollError)
  })

  it('should refuse a poll on someone else message', async () => {
    const { message, sam } = await setUp()

    await expect(
      run((trx) =>
        createPoll(trx, sam, {
          id: crypto.randomUUID(),
          messageId: message.id,
          question: 'Q?',
          options: OPTIONS,
          allowsMultiple: false,
        }),
      ),
    ).rejects.toThrow(ForbiddenError)
  })

  it('should censor the question and options', async () => {
    const { organisation, ownerActor, room, jane } = await setUp()
    await run((trx) => setBlockedWords(trx, ownerActor, { organisationId: organisation.id, words: ['rude'] }))
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })

    const poll = await run((trx) =>
      createPoll(trx, jane, {
        id: crypto.randomUUID(),
        messageId: message.id,
        question: 'Rude question?',
        options: [
          { id: 'a', text: 'rude' },
          { id: 'b', text: 'fine' },
        ],
        allowsMultiple: false,
      }),
    )

    expect(poll.question).toBe('**** question?')
    expect(poll.options.map((option) => option.text)).toEqual(['****', 'fine'])
  })
})

describe('castVote', () => {
  it('should record one vote per person, the later one winning', async () => {
    const { jane, sam, vote, readVotes } = await setUp()

    await vote(jane, ['a'], new Date(Date.now() - 2000))
    await vote(jane, ['b'], new Date(Date.now() - 1000))
    await vote(sam, ['a'])

    expect(await readVotes()).toEqual(
      expect.arrayContaining([
        { userId: jane.userId, optionIds: ['b'] },
        { userId: sam.userId, optionIds: ['a'] },
      ]),
    )
  })

  it('should not let an older vote from an offline device undo a newer one', async () => {
    const { jane, vote, readVotes } = await setUp()

    await vote(jane, ['b'], new Date(Date.now() - 1000))
    await vote(jane, ['a'], new Date(Date.now() - 60_000))

    expect(await readVotes()).toEqual([{ userId: jane.userId, optionIds: ['b'] }])
  })

  it('should refuse several options unless the poll allows it', async () => {
    const single = await setUp()
    await expect(single.vote(single.jane, ['a', 'b'])).rejects.toThrow(InvalidVoteError)

    const multiple = await setUp({ allowsMultiple: true })
    await multiple.vote(multiple.jane, ['b', 'a', 'a'])
    expect(await multiple.readVotes()).toEqual([{ userId: multiple.jane.userId, optionIds: ['a', 'b'] }])
  })

  it('should refuse an option the poll does not have, and no option at all', async () => {
    const { jane, vote } = await setUp()

    await expect(vote(jane, ['z'])).rejects.toThrow(InvalidVoteError)
    await expect(vote(jane, [])).rejects.toThrow(InvalidVoteError)
  })

  it('should refuse a vote id not made from the poll and the person', async () => {
    const { jane, poll } = await setUp()

    await expect(
      run((trx) =>
        castVote(trx, jane, { id: crypto.randomUUID(), pollId: poll.id, optionIds: ['a'], votedAt: new Date() }),
      ),
    ).rejects.toThrow(InvalidIdError)
  })

  it('should count a vote cast before the closing time even if it arrives after', async () => {
    const closesAt = new Date(Date.now() - 60_000)
    const { jane, vote, readVotes } = await setUp({ closesAt })

    await vote(jane, ['a'], new Date(closesAt.getTime() - 60_000))
    await expect(vote(jane, ['b'])).rejects.toThrow(PollClosedError)

    expect(await readVotes()).toEqual([{ userId: jane.userId, optionIds: ['a'] }])
  })

  it('should refuse any vote once someone closed the poll', async () => {
    const { jane, sam, poll, vote } = await setUp()
    await run((trx) => closePoll(trx, jane, { pollId: poll.id }))

    await expect(vote(sam, ['a'], new Date(Date.now() - 60_000))).rejects.toThrow(PollClosedError)
  })

  it('should refuse a vote on a poll that is gone', async () => {
    const { jane, message, poll } = await setUp()
    await run((trx) => deleteMessage(trx, jane, { messageId: message.id }))

    await expect(
      run((trx) =>
        castVote(trx, jane, {
          id: makeKeyedId('poll_vote', poll.id, jane.userId),
          pollId: poll.id,
          optionIds: ['a'],
          votedAt: new Date(),
        }),
      ),
    ).rejects.toThrow(ParentMissingError)
  })
})

describe('retractVote', () => {
  it('should take back only the actor own vote', async () => {
    const { jane, sam, poll, vote, readVotes } = await setUp()
    await vote(jane, ['a'])
    await vote(sam, ['b'])

    await run((trx) => retractVote(trx, jane, { pollId: poll.id }))

    expect(await readVotes()).toEqual([{ userId: sam.userId, optionIds: ['b'] }])
  })
})

describe('the audit log', () => {
  it('should log a changed vote, a vote taken back and a close, but not a first vote or the same vote again', async () => {
    const { ownerActor, jane, poll, vote } = await setUp()

    await vote(jane, ['a'], new Date(Date.now() - 3000))
    await vote(jane, ['a'], new Date(Date.now() - 2000))
    await vote(jane, ['b'], new Date(Date.now() - 1000))
    await run((trx) => retractVote(trx, jane, { pollId: poll.id }))
    await run((trx) => closePoll(trx, ownerActor, { pollId: poll.id }))
    await run((trx) => closePoll(trx, ownerActor, { pollId: poll.id }))

    expect(await readAuditEvents(testDatabase.db, poll.id)).toMatchObject([
      { action: 'poll.change_vote', actor_user_id: jane.userId, details: { from: ['a'], to: ['b'] } },
      { action: 'poll.retract_vote', actor_user_id: jane.userId, details: { optionIds: ['b'] } },
      { action: 'poll.close', actor_user_id: ownerActor.userId },
    ])
  })
})

describe('closePoll', () => {
  it('should let the author or an admin close it, but not another member', async () => {
    const { ownerActor, sam, poll } = await setUp()

    await expect(run((trx) => closePoll(trx, sam, { pollId: poll.id }))).rejects.toThrow(ForbiddenError)

    const closed = await run((trx) => closePoll(trx, ownerActor, { pollId: poll.id }))
    expect(closed.closed_at).toBeInstanceOf(Date)
    expect(closed.closed_by_user_id).toBe(ownerActor.userId)
  })
})

describe('deleting a message with a poll', () => {
  it('should remove the poll and its votes', async () => {
    const { jane, message, poll, vote } = await setUp()
    await vote(jane, ['a'])

    await run((trx) => deleteMessage(trx, jane, { messageId: message.id }))

    expect(await testDatabase.db.selectFrom('sync.poll').select('id').where('id', '=', poll.id).execute()).toEqual([])
    expect(
      await testDatabase.db.selectFrom('sync.poll_vote').select('id').where('poll_id', '=', poll.id).execute(),
    ).toEqual([])
  })
})
