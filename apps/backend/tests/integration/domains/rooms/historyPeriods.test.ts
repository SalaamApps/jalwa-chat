import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { RoomHistory, RoomMemberSource } from '@jalwa/shared/rooms'
import { describe, expect, it } from 'vitest'

import listMessages from '../../../../src/domains/messages/listMessages.ts'
import setReaction from '../../../../src/domains/reactions/setReaction.ts'
import addRoomMembers from '../../../../src/domains/rooms/addRoomMembers.ts'
import grantRoomAccess from '../../../../src/domains/rooms/grantRoomAccess.ts'
import moveMembersToCurrentPeriod from '../../../../src/domains/rooms/moveMembersToCurrentPeriod.ts'
import revokeRoomAccess from '../../../../src/domains/rooms/revokeRoomAccess.ts'
import setRoomAdmin from '../../../../src/domains/rooms/setRoomAdmin.ts'
import linkAccount from '../../../../src/domains/members/linkAccount.ts'
import ParentMissingError from '../../../../src/errors/ParentMissingError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const setUp = async () => {
  const setup = await setUpRoomWithMembers(testDatabase.db)
  const addFromJoining = (userIds: string[]) =>
    testDatabase.db
      .transaction()
      .execute((trx) =>
        addRoomMembers(trx, setup.ownerActor, { roomId: setup.room.id, userIds, history: RoomHistory.fromJoining }),
      )
  const addNewcomer = async () => {
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: setup.organisation.id,
      workspaceId: setup.workspace.id,
    })
    return member.userId
  }

  return { ...setup, addFromJoining, addNewcomer }
}

const readPeriods = (roomId: string) =>
  testDatabase.db
    .selectFrom('app.room_period')
    .select(['id', 'start_seq'])
    .where('room_id', '=', roomId)
    .orderBy('start_seq')
    .execute()

const readMemberPeriodIds = async (roomId: string, userId: string) => {
  const rows = await testDatabase.db
    .selectFrom('sync.member_period')
    .innerJoin('app.room_period', 'app.room_period.id', 'sync.member_period.room_period_id')
    .select('sync.member_period.room_period_id')
    .where('sync.member_period.room_id', '=', roomId)
    .where('sync.member_period.user_id', '=', userId)
    .orderBy('app.room_period.start_seq')
    .execute()
  return rows.map((row) => row.room_period_id)
}

const isReader = async (roomId: string, userId: string) =>
  Boolean(
    await testDatabase.db
      .selectFrom('sync.room_reader')
      .select('id')
      .where('room_id', '=', roomId)
      .where('user_id', '=', userId)
      .executeTakeFirst(),
  )

describe('history periods', () => {
  it('should give a room no periods while everyone reads it in full', async () => {
    const { room, jane } = await setUp()

    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })

    expect(message.room_period_id).toBeNull()
    expect(await readPeriods(room.id)).toEqual([])
  })

  it('should give someone added from when they join only the period that starts then', async () => {
    const { room, jane, addFromJoining, addNewcomer } = await setUp()
    const before = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'Before' })
    const newcomerId = await addNewcomer()

    await addFromJoining([newcomerId])
    const after = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'After' })

    const [period] = await readPeriods(room.id)
    expect(period?.start_seq).toBeGreaterThan(before.seq)
    expect(await readMemberPeriodIds(room.id, newcomerId)).toEqual([period?.id])
    expect(await isReader(room.id, newcomerId)).toBe(false)
    expect(await isReader(room.id, jane.userId)).toBe(true)
    expect(before.room_period_id).toBeNull()
    expect(after.room_period_id).toBe(period?.id)

    const newcomer = await loadActor(testDatabase.db, newcomerId)
    const messages = await listMessages(testDatabase.db, newcomer, { roomId: room.id, limit: 50 })
    expect(messages.map((message) => message.content)).toEqual(['After'])
  })

  it('should put the newcomer member row and joined line in the new period', async () => {
    const { room, addFromJoining, addNewcomer } = await setUp()
    const newcomerId = await addNewcomer()

    await addFromJoining([newcomerId])

    const [period] = await readPeriods(room.id)
    const [member, joined] = await Promise.all([
      testDatabase.db
        .selectFrom('sync.room_member')
        .select('room_period_id')
        .where('room_id', '=', room.id)
        .where('user_id', '=', newcomerId)
        .executeTakeFirstOrThrow(),
      testDatabase.db
        .selectFrom('sync.room_event')
        .select('room_period_id')
        .where('room_id', '=', room.id)
        .where('user_id', '=', newcomerId)
        .executeTakeFirstOrThrow(),
    ])
    expect(member.room_period_id).toBe(period?.id)
    expect(joined.room_period_id).toBe(period?.id)
  })

  it('should start one period for people added together, and none while the current one holds no message', async () => {
    const { room, addFromJoining, addNewcomer } = await setUp()
    const [first, second, third] = await Promise.all([addNewcomer(), addNewcomer(), addNewcomer()])

    await addFromJoining([first, second])
    await addFromJoining([third])

    const periods = await readPeriods(room.id)
    expect(periods).toHaveLength(1)
    for (const userId of [first, second, third]) {
      expect(await readMemberPeriodIds(room.id, userId)).toEqual([periods[0]?.id])
    }
  })

  it('should give an earlier newcomer every later period, and a later newcomer only theirs', async () => {
    const { room, jane, addFromJoining, addNewcomer } = await setUp()
    const [earlier, later] = await Promise.all([addNewcomer(), addNewcomer()])

    await addFromJoining([earlier])
    await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    await addFromJoining([later])

    const [firstPeriod, secondPeriod] = await readPeriods(room.id)
    expect(await readMemberPeriodIds(room.id, earlier)).toEqual([firstPeriod?.id, secondPeriod?.id])
    expect(await readMemberPeriodIds(room.id, later)).toEqual([secondPeriod?.id])
  })

  it('should move every member row into the current period, those who left included', async () => {
    const { room, jane, sam, addFromJoining, addNewcomer } = await setUp()
    await testDatabase.db
      .transaction()
      .execute((trx) =>
        revokeRoomAccess(trx, { roomId: room.id, userIds: [sam.userId], source: RoomMemberSource.direct }),
      )

    await addFromJoining([await addNewcomer()])
    await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    await addFromJoining([await addNewcomer()])
    await moveMembersToCurrentPeriod(testDatabase.db, room.id)

    const [, currentPeriod] = await readPeriods(room.id)
    const members = await testDatabase.db
      .selectFrom('sync.room_member')
      .select(['user_id', 'room_period_id'])
      .where('room_id', '=', room.id)
      .execute()
    expect(members.length).toBeGreaterThan(3)
    expect(members.every((member) => member.room_period_id === currentPeriod?.id)).toBe(true)
  })

  it('should fail, to run again, while another transaction holds a member row it has to move', async () => {
    const { room, jane, addFromJoining, addNewcomer } = await setUp()
    await addFromJoining([await addNewcomer()])
    await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    await addFromJoining([await addNewcomer()])

    const { promise: released, resolve: release } = Promise.withResolvers<undefined>()
    const { promise: locked, resolve: markLocked } = Promise.withResolvers<undefined>()
    const holding = testDatabase.db.transaction().execute(async (trx) => {
      await trx
        .selectFrom('sync.room_member')
        .select('id')
        .where('room_id', '=', room.id)
        .where('user_id', '=', jane.userId)
        .forUpdate()
        .execute()
      markLocked(undefined)
      await released
    })
    await locked

    await expect(moveMembersToCurrentPeriod(testDatabase.db, room.id)).rejects.toThrow()

    release(undefined)
    await holding
    await moveMembersToCurrentPeriod(testDatabase.db, room.id)
  })

  it('should swap periods for the whole room when someone is given the earlier messages', async () => {
    const { room, ownerActor, addFromJoining, addNewcomer } = await setUp()
    const newcomerId = await addNewcomer()
    await addFromJoining([newcomerId])

    await testDatabase.db
      .transaction()
      .execute((trx) =>
        addRoomMembers(trx, ownerActor, { roomId: room.id, userIds: [newcomerId], history: RoomHistory.full }),
      )

    expect(await isReader(room.id, newcomerId)).toBe(true)
    expect(await readMemberPeriodIds(room.id, newcomerId)).toEqual([])
  })

  it('should read the room in full while any source gives it in full, and narrow when that source goes', async () => {
    const { room, addFromJoining, addNewcomer } = await setUp()
    const newcomerId = await addNewcomer()
    await addFromJoining([newcomerId])
    await testDatabase.db.transaction().execute((trx) =>
      grantRoomAccess(trx, {
        roomId: room.id,
        userIds: [newcomerId],
        source: RoomMemberSource.workspace,
        grantedByUserId: null,
      }),
    )
    expect(await isReader(room.id, newcomerId)).toBe(true)

    await testDatabase.db
      .transaction()
      .execute((trx) =>
        revokeRoomAccess(trx, { roomId: room.id, userIds: [newcomerId], source: RoomMemberSource.workspace }),
      )

    const [period] = await readPeriods(room.id)
    expect(await isReader(room.id, newcomerId)).toBe(false)
    expect(await readMemberPeriodIds(room.id, newcomerId)).toEqual([period?.id])
  })

  it('should give a new room admin the room in full', async () => {
    const { room, ownerActor, addFromJoining, addNewcomer } = await setUp()
    const newcomerId = await addNewcomer()
    await addFromJoining([newcomerId])

    await testDatabase.db
      .transaction()
      .execute((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: newcomerId, admin: true }))

    expect(await isReader(room.id, newcomerId)).toBe(true)
    expect(await readMemberPeriodIds(room.id, newcomerId)).toEqual([])
  })

  it('should refuse a reaction or reply to a message from before someone joined', async () => {
    const { room, jane, addFromJoining, addNewcomer } = await setUp()
    const before = await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    const newcomerId = await addFromJoiningNewcomer(addNewcomer, addFromJoining)
    const newcomer = await loadActor(testDatabase.db, newcomerId)

    await expect(
      testDatabase.db.transaction().execute((trx) =>
        setReaction(trx, newcomer, {
          id: makeKeyedId('message_reaction', before.id, newcomerId),
          messageId: before.id,
          emoji: '👍',
          reactedAt: new Date(),
        }),
      ),
    ).rejects.toThrow(ParentMissingError)
    await expect(
      postTestMessage(testDatabase.db, newcomer, { roomId: room.id, replyToMessageId: before.id }),
    ).rejects.toThrow(ParentMissingError)
    await expect(postTestMessage(testDatabase.db, newcomer, { roomId: room.id, threadId: before.id })).rejects.toThrow(
      ParentMissingError,
    )
  })

  it('should put a thread reply in its root period, so it never reaches someone who cannot see the root', async () => {
    const { room, jane, addFromJoining, addNewcomer } = await setUp()
    const root = await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    await addFromJoiningNewcomer(addNewcomer, addFromJoining)

    const reply = await postTestMessage(testDatabase.db, jane, { roomId: room.id, threadId: root.id })

    expect(reply.room_period_id).toBeNull()
  })

  it('should put a message written offline before someone joined in the period it was written in', async () => {
    const { room, jane, addFromJoining, addNewcomer } = await setUp()
    const writtenAt = new Date(Date.now() - 60 * 1000) // a minute ago
    await addFromJoiningNewcomer(addNewcomer, addFromJoining)

    const offline = await postTestMessage(testDatabase.db, jane, { roomId: room.id, clientCreatedAt: writtenAt })

    expect(offline.room_period_id).toBeNull()
  })

  it('should never put a newcomer own message before their first period, whatever their clock says', async () => {
    const { room, addFromJoining, addNewcomer } = await setUp()
    const newcomerId = await addFromJoiningNewcomer(addNewcomer, addFromJoining)
    const newcomer = await loadActor(testDatabase.db, newcomerId)

    const message = await postTestMessage(testDatabase.db, newcomer, {
      roomId: room.id,
      clientCreatedAt: new Date(Date.now() - 60 * 60 * 1000), // an hour ago
    })

    const [period] = await readPeriods(room.id)
    expect(message.room_period_id).toBe(period?.id)
  })

  it('should bring a main account in from where its linked account reads, never further back', async () => {
    const { organisation, workspace, ownerActor, room, addFromJoining } = await setUp()
    const [main, linked] = await Promise.all([
      addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id }),
      addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id }),
    ])
    await testDatabase.db.transaction().execute((trx) =>
      linkAccount(trx, ownerActor, {
        workspaceId: workspace.id,
        linkedUserId: linked.userId,
        mainUserId: main.userId,
      }),
    )

    await addFromJoining([linked.userId])

    const [period] = await readPeriods(room.id)
    expect(await isReader(room.id, main.userId)).toBe(false)
    expect(await readMemberPeriodIds(room.id, main.userId)).toEqual([period?.id])
  })
})

const addFromJoiningNewcomer = async (
  addNewcomer: () => Promise<string>,
  addFromJoining: (userIds: string[]) => Promise<unknown>,
) => {
  const newcomerId = await addNewcomer()
  await addFromJoining([newcomerId])
  return newcomerId
}
