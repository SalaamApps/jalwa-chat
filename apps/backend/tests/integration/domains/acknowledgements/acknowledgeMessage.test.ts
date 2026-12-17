import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { describe, expect, it } from 'vitest'

import acknowledgeMessage from '../../../../src/domains/acknowledgements/acknowledgeMessage.ts'
import deleteMessage from '../../../../src/domains/messages/deleteMessage.ts'
import InvalidIdError from '../../../../src/errors/InvalidIdError.ts'
import MessageDeletedError from '../../../../src/errors/MessageDeletedError.ts'
import NotAcknowledgeableError from '../../../../src/errors/NotAcknowledgeableError.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const acknowledge = (actor: Actor, messageId: string, acknowledgedAt = new Date()) =>
  testDatabase.db.transaction().execute((trx) =>
    acknowledgeMessage(trx, actor, {
      id: makeKeyedId('message_acknowledgement', messageId, actor.userId),
      messageId,
      acknowledgedAt,
    }),
  )

const acknowledgementsOf = (messageId: string) =>
  testDatabase.db
    .selectFrom('sync.message_acknowledgement')
    .select(['user_id', 'acknowledged_at'])
    .where('message_id', '=', messageId)
    .execute()

describe('acknowledgeMessage', () => {
  it('should record that someone acknowledged an important message, once, at the first time', async () => {
    const { ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const message = await postTestMessage(testDatabase.db, ownerActor, {
      roomId: room.id,
      content: '<!important> Trip letters back by Friday',
    })

    await acknowledge(jane, message.id, new Date(Date.now() - 60_000))
    const [first] = await acknowledgementsOf(message.id)
    await acknowledge(jane, message.id)

    expect(first?.user_id).toBe(jane.userId)
    expect(await acknowledgementsOf(message.id)).toEqual([first])
  })

  it('should refuse a message that is not important, the sender’s own, someone else’s id, or one deleted', async () => {
    const { ownerActor, room, jane, olly } = await setUpRoomWithMembers(testDatabase.db)
    const plain = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Hello' })
    const important = await postTestMessage(testDatabase.db, ownerActor, {
      roomId: room.id,
      content: '<!important> Hello',
    })

    await expect(acknowledge(jane, plain.id)).rejects.toThrow(NotAcknowledgeableError)
    await expect(acknowledge(ownerActor, important.id)).rejects.toThrow(NotAcknowledgeableError)
    await expect(
      testDatabase.db.transaction().execute((trx) =>
        acknowledgeMessage(trx, jane, {
          id: makeKeyedId('message_acknowledgement', important.id, olly.userId),
          messageId: important.id,
          acknowledgedAt: new Date(),
        }),
      ),
    ).rejects.toThrow(InvalidIdError)
    // Olly isn't in the room
    await expect(acknowledge(olly, important.id)).rejects.toThrow()
  })

  it('should take an acknowledgement away with its message, and refuse one after', async () => {
    const { ownerActor, room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const message = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: '<!important> Hi' })
    await acknowledge(jane, message.id)

    await testDatabase.db.transaction().execute((trx) => deleteMessage(trx, ownerActor, { messageId: message.id }))

    expect(await acknowledgementsOf(message.id)).toEqual([])
    await expect(acknowledge(sam, message.id)).rejects.toThrow(MessageDeletedError)
  })
})
