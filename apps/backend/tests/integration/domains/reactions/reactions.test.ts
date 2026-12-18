import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import deleteMessage from '../../../../src/domains/messages/deleteMessage.ts'
import removeReaction from '../../../../src/domains/reactions/removeReaction.ts'
import setReaction from '../../../../src/domains/reactions/setReaction.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import InvalidEmojiError from '../../../../src/errors/InvalidEmojiError.ts'
import InvalidIdError from '../../../../src/errors/InvalidIdError.ts'
import MessageDeletedError from '../../../../src/errors/MessageDeletedError.ts'
import ParentMissingError from '../../../../src/errors/ParentMissingError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import readAuditEvents from '../../../harness/readAuditEvents.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const setUp = async () => {
  const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
  const jane = await addTestWorkspaceMember(testDatabase.db, {
    organisationId: organisation.id,
    workspaceId: workspace.id,
  })
  const room = await createTestRoom(testDatabase.db, ownerActor, {
    workspaceId: workspace.id,
    memberUserIds: [jane.userId],
  })
  const janeActor = await loadActor(testDatabase.db, jane.userId)
  const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id })
  const react = (actor: Actor, emoji: string, reactedAt = new Date(), messageId = message.id) =>
    run((trx) =>
      setReaction(trx, actor, {
        id: makeKeyedId('message_reaction', messageId, actor.userId),
        messageId,
        emoji,
        reactedAt,
      }),
    )
  const readReactions = () =>
    testDatabase.db
      .selectFrom('sync.message_reaction')
      .select(['user_id', 'emoji'])
      .where('message_id', '=', message.id)
      .execute()
  return { organisation, workspace, ownerActor, room, message, jane: janeActor, react, readReactions }
}

describe('setReaction', () => {
  it('should add a reaction carrying the message room keys', async () => {
    const { message, jane, react } = await setUp()

    await react(jane, '👍')

    const reaction = await testDatabase.db
      .selectFrom('sync.message_reaction')
      .selectAll()
      .where('message_id', '=', message.id)
      .executeTakeFirstOrThrow()
    expect(reaction).toMatchObject({
      emoji: '👍',
      room_id: message.room_id,
      workspace_id: message.workspace_id,
      week: message.week,
    })
  })

  it('should keep one reaction per person, the later one winning', async () => {
    const { jane, react, readReactions } = await setUp()

    await react(jane, '👍', new Date(Date.now() - 2000))
    await react(jane, '❤️', new Date(Date.now() - 1000))

    expect(await readReactions()).toEqual([{ user_id: jane.userId, emoji: '❤️' }])
  })

  it('should not let an older reaction from an offline device undo a newer one', async () => {
    const { jane, react, readReactions } = await setUp()

    await react(jane, '❤️', new Date(Date.now() - 1000))
    await react(jane, '👍', new Date(Date.now() - 60_000))

    expect(await readReactions()).toEqual([{ user_id: jane.userId, emoji: '❤️' }])
  })

  it('should refuse an id that is not made from the message and the person', async () => {
    const { message, jane } = await setUp()

    await expect(
      run((trx) =>
        setReaction(trx, jane, { id: crypto.randomUUID(), messageId: message.id, emoji: '👍', reactedAt: new Date() }),
      ),
    ).rejects.toThrow(InvalidIdError)
  })

  it('should refuse something that is not one emoji', async () => {
    const { jane, react } = await setUp()

    await expect(react(jane, 'lol')).rejects.toThrow(InvalidEmojiError)
    await expect(react(jane, '👍👍')).rejects.toThrow(InvalidEmojiError)
  })

  it('should refuse a reaction to a message that is gone or deleted', async () => {
    const { jane, ownerActor, message, react } = await setUp()

    await expect(react(jane, '👍', new Date(), crypto.randomUUID())).rejects.toThrow(ParentMissingError)

    await run((trx) => deleteMessage(trx, ownerActor, { messageId: message.id }))
    await expect(react(jane, '👍')).rejects.toThrow(MessageDeletedError)
  })

  it('should refuse someone who cannot read the room', async () => {
    const { organisation, workspace, react } = await setUp()
    const outsider = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.member,
    })

    await expect(react(outsider.actor, '👍')).rejects.toThrow(ForbiddenError)
  })
})

describe('a reaction racing a delete', () => {
  it('should never leave a reaction on a deleted message', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const { ownerActor, jane, message, react, readReactions } = await setUp()

      await Promise.allSettled([
        react(jane, '👍'),
        run((trx) => deleteMessage(trx, ownerActor, { messageId: message.id })),
      ])

      expect(await readReactions()).toEqual([])
    }
  })
})

describe('removeReaction', () => {
  it('should remove only the actor own reaction', async () => {
    const { ownerActor, jane, message, react, readReactions } = await setUp()
    await react(jane, '👍')
    await react(ownerActor, '🎉')

    await run((trx) => removeReaction(trx, jane, { messageId: message.id }))

    expect(await readReactions()).toEqual([{ user_id: ownerActor.userId, emoji: '🎉' }])
  })
})

describe('the audit log', () => {
  it('should log a changed or removed reaction, but not a first reaction or the same one again', async () => {
    const { message, jane, react } = await setUp()

    await react(jane, '👍', new Date(Date.now() - 2000))
    await react(jane, '👍', new Date(Date.now() - 1000))
    await react(jane, '❤️')
    await run((trx) => removeReaction(trx, jane, { messageId: message.id }))
    await run((trx) => removeReaction(trx, jane, { messageId: message.id }))

    expect(await readAuditEvents(testDatabase.db, message.id)).toMatchObject([
      { action: 'reaction.change', actor_user_id: jane.userId, details: { from: '👍', to: '❤️' } },
      { action: 'reaction.remove', actor_user_id: jane.userId, details: { emoji: '❤️' } },
    ])
  })
})

describe('deleting a message', () => {
  it('should remove its reactions', async () => {
    const { ownerActor, jane, message, react, readReactions } = await setUp()
    await react(jane, '👍')

    await run((trx) => deleteMessage(trx, ownerActor, { messageId: message.id }))

    expect(await readReactions()).toEqual([])
  })
})
