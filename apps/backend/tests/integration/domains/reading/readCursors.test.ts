import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import projectRoomReceipts from '../../../../src/domains/reading/projectRoomReceipts.ts'
import setReadCursor, { makeReadCursorId } from '../../../../src/domains/reading/setReadCursor.ts'
import addRoomMembers from '../../../../src/domains/rooms/addRoomMembers.ts'
import leaveRoom from '../../../../src/domains/rooms/leaveRoom.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import InvalidIdError from '../../../../src/errors/InvalidIdError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const setUp = async () => {
  const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
  const member = await addTestWorkspaceMember(testDatabase.db, {
    organisationId: organisation.id,
    workspaceId: workspace.id,
  })
  const room = await createTestRoom(testDatabase.db, ownerActor, {
    workspaceId: workspace.id,
    memberUserIds: [member.userId],
  })
  const jane = await loadActor(testDatabase.db, member.userId)
  for (let index = 0; index < 5; index++) await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id })
  const lastSeq = (
    await testDatabase.db.selectFrom('app.room').select('last_seq').where('id', '=', room.id).executeTakeFirstOrThrow()
  ).last_seq

  const setCursor = (actor: Actor, readSeq: number, receivedSeq = readSeq) =>
    run((trx) =>
      setReadCursor(trx, actor, { id: makeReadCursorId(actor.userId, room.id), roomId: room.id, readSeq, receivedSeq }),
    )
  const readCursor = (userId: string) =>
    testDatabase.db
      .selectFrom('sync.read_cursor')
      .select(['read_seq', 'received_seq'])
      .where('id', '=', makeReadCursorId(userId, room.id))
      .executeTakeFirst()

  return { organisation, workspace, ownerActor, room, jane, lastSeq, setCursor, readCursor, member }
}

describe('setReadCursor', () => {
  it("should keep a task sender's cursor in each person's private thread apart, and refuse one keyed otherwise", async () => {
    const { ownerActor, room, member, lastSeq } = await setUp()
    const threadId = (
      await testDatabase.db
        .selectFrom('sync.message')
        .select('id')
        .where('room_id', '=', room.id)
        .executeTakeFirstOrThrow()
    ).id
    const other = crypto.randomUUID()
    const cursor = (threadUserId: string, readSeq: number) =>
      run((trx) =>
        setReadCursor(trx, ownerActor, {
          id: makeReadCursorId(ownerActor.userId, room.id, threadId, threadUserId),
          roomId: room.id,
          threadId,
          threadUserId,
          readSeq,
          receivedSeq: readSeq,
        }),
      )

    await cursor(member.userId, lastSeq)
    await cursor(other, lastSeq - 2)
    const rows = await testDatabase.db
      .selectFrom('sync.read_cursor')
      .select(['thread_user_id', 'read_seq'])
      .where('thread_id', '=', threadId)
      .orderBy('read_seq')
      .execute()

    expect(rows).toEqual([
      { thread_user_id: other, read_seq: lastSeq - 2 },
      { thread_user_id: member.userId, read_seq: lastSeq },
    ])
    await expect(
      run((trx) =>
        setReadCursor(trx, ownerActor, {
          id: makeReadCursorId(ownerActor.userId, room.id, threadId),
          roomId: room.id,
          threadId,
          threadUserId: member.userId,
          readSeq: 1,
          receivedSeq: 1,
        }),
      ),
    ).rejects.toThrow(InvalidIdError)
  })

  it('should move a cursor forward and never back', async () => {
    const { jane, lastSeq, setCursor, readCursor } = await setUp()

    await setCursor(jane, lastSeq - 1)
    await setCursor(jane, lastSeq - 3)

    expect(await readCursor(jane.userId)).toEqual({ read_seq: lastSeq - 1, received_seq: lastSeq - 1 })
  })

  it('should move received ahead of read on its own, and keep it from falling behind read', async () => {
    const { jane, lastSeq, setCursor, readCursor } = await setUp()

    await setCursor(jane, lastSeq - 3, lastSeq)
    expect(await readCursor(jane.userId)).toEqual({ read_seq: lastSeq - 3, received_seq: lastSeq })

    await setCursor(jane, lastSeq, 0)
    expect(await readCursor(jane.userId)).toEqual({ read_seq: lastSeq, received_seq: lastSeq })
  })

  it('should update the receipts only for a cursor that moved, as a push and the app may both say a message arrived', async () => {
    const { jane, room, lastSeq, setCursor } = await setUp()
    const receiptsJob = () =>
      testDatabase.db
        .selectFrom('app.job')
        .select('id')
        .where('key', '=', `project_room_receipts:${room.id}`)
        .executeTakeFirst()

    await setCursor(jane, lastSeq - 3, lastSeq)
    expect(await receiptsJob()).toBeDefined()

    await testDatabase.db.deleteFrom('app.job').execute()
    await setCursor(jane, lastSeq - 3, lastSeq)
    expect(await receiptsJob()).toBeUndefined()
  })

  it('should hold a cursor beyond the last message to it', async () => {
    const { jane, lastSeq, setCursor, readCursor } = await setUp()

    await setCursor(jane, lastSeq + 1000)

    expect(await readCursor(jane.userId)).toEqual({ read_seq: lastSeq, received_seq: lastSeq })
  })

  it('should refuse an id not made from the person and the room', async () => {
    const { jane, room } = await setUp()

    await expect(
      run((trx) => setReadCursor(trx, jane, { id: crypto.randomUUID(), roomId: room.id, readSeq: 1, receivedSeq: 1 })),
    ).rejects.toThrow(InvalidIdError)
  })

  it('should refuse someone who left the room', async () => {
    const { jane, room, setCursor } = await setUp()
    await run((trx) => leaveRoom(trx, jane, { roomId: room.id }))

    await expect(setCursor(await loadActor(testDatabase.db, jane.userId), 1)).rejects.toThrow(ForbiddenError)
  })

  it('should start a new member with everything already in the room read', async () => {
    const { organisation, workspace, ownerActor, room, lastSeq, readCursor } = await setUp()
    const newcomer = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })

    await testDatabase.db.deleteFrom('app.job').execute()

    await run((trx) => addRoomMembers(trx, ownerActor, { roomId: room.id, userIds: [newcomer.userId] }))

    expect(await readCursor(newcomer.userId)).toEqual({ read_seq: lastSeq, received_seq: lastSeq })
    // The sender's ticks count them as read, with no cursor from them to bring the receipts up to date
    const job = await testDatabase.db
      .selectFrom('app.job')
      .select('payload')
      .where('key', '=', `project_room_receipts:${room.id}`)
      .executeTakeFirst()
    expect(job?.payload).toEqual({ roomId: room.id })
  })
})

describe('projectRoomReceipts', () => {
  it('should give each active member a receipt from their cursor, and change only what moved', async () => {
    const { room, jane, ownerActor, lastSeq, setCursor } = await setUp()
    await setCursor(jane, lastSeq - 2, lastSeq)

    await run((trx) => projectRoomReceipts(trx, { roomId: room.id }))

    const receipts = await testDatabase.db
      .selectFrom('sync.room_receipt')
      .select(['user_id', 'read_seq', 'received_seq'])
      .where('room_id', '=', room.id)
      .execute()
    expect(receipts).toEqual(
      expect.arrayContaining([
        { user_id: jane.userId, read_seq: lastSeq - 2, received_seq: lastSeq },
        expect.objectContaining({ user_id: ownerActor.userId }),
      ]),
    )
  })

  it('should move every receipt whose cursor moved since', async () => {
    const { room, jane, ownerActor, lastSeq, setCursor } = await setUp()
    await setCursor(jane, 1)
    await setCursor(ownerActor, 1)
    await run((trx) => projectRoomReceipts(trx, { roomId: room.id }))
    await setCursor(jane, lastSeq - 1, lastSeq)
    await setCursor(ownerActor, lastSeq)

    await run((trx) => projectRoomReceipts(trx, { roomId: room.id }))

    const receipts = await testDatabase.db
      .selectFrom('sync.room_receipt')
      .select(['user_id', 'read_seq', 'received_seq'])
      .where('room_id', '=', room.id)
      .execute()
    expect(receipts).toEqual(
      expect.arrayContaining([
        { user_id: jane.userId, read_seq: lastSeq - 1, received_seq: lastSeq },
        { user_id: ownerActor.userId, read_seq: lastSeq, received_seq: lastSeq },
      ]),
    )
  })

  it('should drop the receipt of someone who left', async () => {
    const { room, jane } = await setUp()
    await run((trx) => projectRoomReceipts(trx, { roomId: room.id }))
    await run((trx) => leaveRoom(trx, jane, { roomId: room.id }))

    await run((trx) => projectRoomReceipts(trx, { roomId: room.id }))

    const receipts = await testDatabase.db
      .selectFrom('sync.room_receipt')
      .select('user_id')
      .where('room_id', '=', room.id)
      .execute()
    expect(receipts.map((row) => row.user_id)).not.toContain(jane.userId)
  })
})
