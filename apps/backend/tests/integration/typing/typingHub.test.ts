import { describe, expect, it } from 'vitest'

import createTypingHub, { type TypingConnection } from '../../../src/typing/createTypingHub.ts'
import setUpRoomWithMembers from '../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const recordingConnection = () => {
  const received: string[] = []
  const connection: TypingConnection = {
    send: (data) => {
      received.push(data)
    },
  }
  return { connection, received }
}

describe('typing hub', () => {
  it('should still reach everyone when sending to one closed socket fails, and drop that one', async () => {
    const { ownerActor, room, jane, sam: samActor } = await setUpRoomWithMembers(testDatabase.db)
    const hub = createTypingHub(testDatabase.db)
    const owner = recordingConnection()
    const sam = recordingConnection()
    const broken: TypingConnection = {
      send: () => {
        throw new Error('The socket closed')
      },
    }
    const janeTyping = recordingConnection()
    await hub.connect(broken, ownerActor.userId)
    await hub.connect(owner.connection, ownerActor.userId)
    await hub.connect(sam.connection, samActor.userId)
    await hub.connect(janeTyping.connection, jane.userId)

    await hub.typing(janeTyping.connection, room.id)

    const event = JSON.stringify({ type: 'typing', roomId: room.id, userId: jane.userId })
    expect(owner.received).toEqual([event])
    expect(sam.received).toEqual([event])
    expect(janeTyping.received).toEqual([])
  })
})
