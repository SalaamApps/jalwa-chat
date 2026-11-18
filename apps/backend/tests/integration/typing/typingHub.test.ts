import { afterEach, describe, expect, it, vi } from 'vitest'

import createTypingHub, { type TypingConnection } from '../../../src/typing/createTypingHub.ts'
import setUpRoomWithMembers from '../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const recordingConnection = () => {
  const received: string[] = []
  const state = { closed: false }
  const connection: TypingConnection = {
    send: (data) => {
      received.push(data)
    },
    close: () => {
      state.closed = true
    },
  }
  return { connection, received, state }
}

const startSession = async (userId: string) =>
  testDatabase.db
    .insertInto('app.session')
    .values({ user_id: userId, token_hash: crypto.randomUUID() })
    .returning(['id', 'user_id as userId'])
    .executeTakeFirstOrThrow()

afterEach(() => {
  vi.useRealTimers()
})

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
      close: () => undefined,
    }
    const janeTyping = recordingConnection()
    const ownerSession = await startSession(ownerActor.userId)
    await hub.connect(broken, ownerSession)
    await hub.connect(owner.connection, ownerSession)
    await hub.connect(sam.connection, await startSession(samActor.userId))
    await hub.connect(janeTyping.connection, await startSession(jane.userId))

    await hub.typing(janeTyping.connection, room.id)

    const event = JSON.stringify({ type: 'typing', roomId: room.id, userId: jane.userId })
    expect(owner.received).toEqual([event])
    expect(sam.received).toEqual([event])
    expect(janeTyping.received).toEqual([])
  })

  it('should close a connection whose session was signed out, once its access is read again', async () => {
    const { ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const hub = createTypingHub(testDatabase.db)
    const owner = recordingConnection()
    const janeTyping = recordingConnection()
    const janeSession = await startSession(jane.userId)
    await hub.connect(owner.connection, await startSession(ownerActor.userId))
    await hub.connect(janeTyping.connection, janeSession)

    await testDatabase.db
      .updateTable('app.session')
      .set({ revoked_at: new Date() })
      .where('id', '=', janeSession.id)
      .execute()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 3 * 60 * 1000) // past the 2 min refresh
    await hub.typing(janeTyping.connection, room.id)

    expect(janeTyping.state.closed).toBe(true)
    expect(owner.received).toEqual([])
  })
})
