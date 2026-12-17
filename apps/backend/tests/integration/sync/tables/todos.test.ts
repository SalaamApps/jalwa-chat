import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { describe, expect, it } from 'vitest'

import createTestDevice, { patch, put, remove } from '../../../harness/crudEntries.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const setUp = async () => {
  const context = await setUpRoomWithMembers(testDatabase.db)
  const ownerDevice = createTestDevice(testDatabase, context.ownerActor)
  const janeDevice = createTestDevice(testDatabase, context.jane)

  const task = (messageId = crypto.randomUUID(), todoId = crypto.randomUUID()) => [
    put('message', messageId, {
      room_id: context.room.id,
      content: 'Bring a signed form',
      client_created_at: new Date().toISOString(),
    }),
    put('todo', todoId, { message_id: messageId, due_at: new Date(Date.now() + 60 * 60 * 1000).toISOString() }),
  ]

  return { ...context, ownerDevice, janeDevice, task }
}

describe('task uploads', () => {
  it('should add a task with its message in one transaction, asking the room', async () => {
    const { ownerDevice, jane, sam, task } = await setUp()
    const todoId = crypto.randomUUID()

    const result = await ownerDevice.send(task(crypto.randomUUID(), todoId))

    expect(result).toEqual({ applied: 1, rejected: 0, parked: 0 })
    const recipients = await testDatabase.db
      .selectFrom('sync.todo_recipient')
      .select('user_id')
      .where('todo_id', '=', todoId)
      .execute()
    expect(recipients.map((row) => row.user_id).toSorted()).toEqual([jane.userId, sam.userId].toSorted())
  })

  it('should refuse a task from a member together with its message', async () => {
    const { janeDevice, task } = await setUp()
    const messageId = crypto.randomUUID()

    const result = await janeDevice.send(task(messageId))

    expect(result.rejected).toBe(1)
    expect((await janeDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual([
      'forbidden',
      'forbidden',
    ])
    const message = await testDatabase.db.selectFrom('sync.message').select('id').where('id', '=', messageId).execute()
    expect(message).toEqual([])
  })

  it('should take a private reply, a response and a review, and close the task', async () => {
    const { ownerDevice, janeDevice, jane, room, task } = await setUp()
    const messageId = crypto.randomUUID()
    const todoId = crypto.randomUUID()
    await ownerDevice.send(task(messageId, todoId))
    const responseId = makeKeyedId('todo_response', todoId, jane.userId)
    const reviewId = makeKeyedId('todo_review', todoId, jane.userId)

    const janeResult = await janeDevice.send(
      [
        put('message', crypto.randomUUID(), {
          room_id: room.id,
          content: 'Done, form attached',
          thread_id: messageId,
          thread_user_id: jane.userId,
          client_created_at: new Date().toISOString(),
        }),
      ],
      [put('todo_response', responseId, { todo_id: todoId, thread_user_id: jane.userId, submitted_at: new Date() })],
    )
    const ownerResult = await ownerDevice.send(
      [
        put('todo_review', reviewId, {
          todo_id: todoId,
          thread_user_id: jane.userId,
          verdict: 'approved',
          reviewed_at: new Date().toISOString(),
        }),
      ],
      [patch('todo', todoId, { closed_at: new Date().toISOString() })],
    )

    expect(janeResult).toEqual({ applied: 2, rejected: 0, parked: 0 })
    expect(ownerResult).toEqual({ applied: 2, rejected: 0, parked: 0 })
    const [review, todo] = await Promise.all([
      testDatabase.db.selectFrom('sync.todo_review').select('verdict').where('id', '=', reviewId).executeTakeFirst(),
      testDatabase.db.selectFrom('sync.todo').select('closed_at').where('id', '=', todoId).executeTakeFirstOrThrow(),
    ])
    expect(review?.verdict).toBe('approved')
    expect(todo.closed_at).not.toBeNull()
  })

  it('should hand in work sent as the apps send it, and keep the work when the task closed meanwhile', async () => {
    const { ownerDevice, janeDevice, jane, room } = await setUp()
    const handInTask = async () => {
      const messageId = crypto.randomUUID()
      const todoId = crypto.randomUUID()
      await ownerDevice.send([
        put('message', messageId, {
          room_id: room.id,
          content: 'Hand in a drawing',
          client_created_at: new Date().toISOString(),
        }),
        put('todo', todoId, { message_id: messageId, needs_hand_in: true }),
      ])
      return { messageId, todoId }
    }
    // The work, then the hand-in in its own transaction, as postMessage writes them
    const sendWork = async ({ messageId, todoId }: { messageId: string; todoId: string }) => {
      const workId = crypto.randomUUID()
      const result = await janeDevice.send(
        [
          put('message', workId, {
            room_id: room.id,
            content: 'My drawing',
            thread_id: messageId,
            thread_user_id: jane.userId,
            client_created_at: new Date().toISOString(),
          }),
        ],
        [
          put('todo_response', makeKeyedId('todo_response', todoId, jane.userId), {
            todo_id: todoId,
            thread_user_id: jane.userId,
            submitted_at: new Date(),
          }),
        ],
      )
      const work = await testDatabase.db.selectFrom('sync.message').select('id').where('id', '=', workId).execute()
      const responses = await testDatabase.db
        .selectFrom('sync.todo_response')
        .select('id')
        .where('todo_id', '=', todoId)
        .execute()
      return { result, isWorkKept: work.length === 1, isHandedIn: responses.length === 1 }
    }

    expect(await sendWork(await handInTask())).toEqual({
      result: { applied: 2, rejected: 0, parked: 0 },
      isWorkKept: true,
      isHandedIn: true,
    })

    const closed = await handInTask()
    await ownerDevice.send([patch('todo', closed.todoId, { closed_at: new Date().toISOString() })])
    expect(await sendWork(closed)).toEqual({
      result: { applied: 1, rejected: 1, parked: 0 },
      isWorkKept: true,
      isHandedIn: false,
    })
    expect((await janeDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual(['todo_closed'])
  })

  it('should take a review again with the same verdict, as a PATCH naming only the time', async () => {
    const { ownerDevice, janeDevice, jane, task } = await setUp()
    const messageId = crypto.randomUUID()
    const todoId = crypto.randomUUID()
    await ownerDevice.send(task(messageId, todoId))
    const reviewId = makeKeyedId('todo_review', todoId, jane.userId)
    await janeDevice.send([
      put('todo_response', makeKeyedId('todo_response', todoId, jane.userId), {
        todo_id: todoId,
        thread_user_id: jane.userId,
        submitted_at: new Date(Date.now() - 60 * 1000).toISOString(),
      }),
    ])
    await ownerDevice.send([
      put('todo_review', reviewId, {
        todo_id: todoId,
        thread_user_id: jane.userId,
        verdict: 'approved',
        reviewed_at: new Date(Date.now() - 30 * 1000).toISOString(),
      }),
    ])
    const reviewedAt = new Date()

    const result = await ownerDevice.send([patch('todo_review', reviewId, { reviewed_at: reviewedAt.toISOString() })])

    expect(result).toEqual({ applied: 1, rejected: 0, parked: 0 })
    const review = await testDatabase.db
      .selectFrom('sync.todo_review')
      .select(['verdict', 'reviewed_at'])
      .where('id', '=', reviewId)
      .executeTakeFirstOrThrow()
    expect(review).toEqual({ verdict: 'approved', reviewed_at: reviewedAt })
  })

  it('should take back a response, and refuse a reply in a task thread that names nobody', async () => {
    const { ownerDevice, janeDevice, jane, room, task } = await setUp()
    const messageId = crypto.randomUUID()
    const todoId = crypto.randomUUID()
    await ownerDevice.send(task(messageId, todoId))
    const responseId = makeKeyedId('todo_response', todoId, jane.userId)
    await janeDevice.send([
      put('todo_response', responseId, { todo_id: todoId, thread_user_id: jane.userId, submitted_at: new Date() }),
    ])

    const result = await janeDevice.send(
      [remove('todo_response', responseId)],
      [
        put('message', crypto.randomUUID(), {
          room_id: room.id,
          content: 'Public?',
          thread_id: messageId,
          client_created_at: new Date().toISOString(),
        }),
      ],
    )

    expect(result).toEqual({ applied: 1, rejected: 1, parked: 0 })
    expect((await janeDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual(['invalid_thread'])
    const response = await testDatabase.db
      .selectFrom('sync.todo_response')
      .select('id')
      .where('id', '=', responseId)
      .execute()
    expect(response).toEqual([])
  })
})
