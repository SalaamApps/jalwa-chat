import type { Actor } from '@jalwa/shared/permissions/Actor'
import { RoomEventType } from '@jalwa/shared/messages'
import { RoleReach, RoomRole, WorkspaceRole } from '@jalwa/shared/roles'
import { RoomAudience, RoomHistory, RoomPostPermission } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import addRoomMembers from '../../../../src/domains/rooms/addRoomMembers.ts'
import leaveRoom from '../../../../src/domains/rooms/leaveRoom.ts'
import setWorkspaceRole from '../../../../src/domains/members/setWorkspaceRole.ts'
import createRole from '../../../../src/domains/roles/createRole.ts'
import refreshRoleHolders from '../../../../src/domains/roles/refreshRoleHolders.ts'
import updateRole from '../../../../src/domains/roles/updateRole.ts'
import removeRoomMember from '../../../../src/domains/rooms/removeRoomMember.ts'
import setRoomAdmin from '../../../../src/domains/rooms/setRoomAdmin.ts'
import updateRoom from '../../../../src/domains/rooms/updateRoom.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import NotFoundError from '../../../../src/errors/NotFoundError.ts'
import NotInWorkspaceError from '../../../../src/errors/NotInWorkspaceError.ts'
import ValidationError from '../../../../src/errors/ValidationError.ts'
import RoomMembershipLockedError from '../../../../src/errors/RoomMembershipLockedError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import readRoomState from '../../../harness/readRoomState.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const setUp = async () => {
  const { organisation, workspace, owner, ownerActor } = await createTestOrganisation(testDatabase.db)
  const addMember = (role = WorkspaceRole.member) =>
    addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id, role })
  const reload = (actor: Actor) => loadActor(testDatabase.db, actor.userId)
  return { organisation, workspace, owner, ownerActor, addMember, reload }
}

describe('updateRoom', () => {
  it('should rename the room on every member room list entry', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })

    await run((trx) => updateRoom(trx, ownerActor, { roomId: room.id, name: 'Year 7 Maths' }))

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.userRooms.every((row) => row.name === 'Year 7 Maths')).toBe(true)
  })

  it('should let a room admin who does not run the workspace make it a broadcast room', async () => {
    const { workspace, ownerActor, addMember, reload } = await setUp()
    const roomAdmin = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [roomAdmin.userId],
    })
    await run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: roomAdmin.userId, admin: true }))

    const updated = await run(async (trx) =>
      updateRoom(trx, await reload(roomAdmin.actor), { roomId: room.id, postPermission: RoomPostPermission.admins }),
    )

    expect(updated.post_permission).toBe(RoomPostPermission.admins)
  })

  it('should stop members of a broadcast room seeing receipts, while its admins still do, and undo it', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const [member, roomAdmin] = await Promise.all([addMember(), addMember()])
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId, roomAdmin.userId],
    })
    await run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: roomAdmin.userId, admin: true }))
    const readSeesReceipts = async () =>
      Object.fromEntries(
        (
          await testDatabase.db
            .selectFrom('sync.room_reader')
            .select(['user_id', 'sees_receipts'])
            .where('room_id', '=', room.id)
            .execute()
        ).map((row) => [row.user_id, row.sees_receipts]),
      )

    await run((trx) => updateRoom(trx, ownerActor, { roomId: room.id, postPermission: RoomPostPermission.admins }))
    expect(await readSeesReceipts()).toEqual({ [member.userId]: false, [roomAdmin.userId]: true })

    await run((trx) => updateRoom(trx, ownerActor, { roomId: room.id, postPermission: RoomPostPermission.everyone }))
    expect(await readSeesReceipts()).toEqual({ [member.userId]: true, [roomAdmin.userId]: true })
  })

  it("should let a member of a broadcast room see receipts once their role may see anyone's message info", async () => {
    const { organisation, workspace, ownerActor, addMember } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
      postPermission: RoomPostPermission.admins,
    })
    const headOfYear = { organisationId: organisation.id, name: 'Head of Year', reach: RoleReach.sharedRooms }
    const role = await run((trx) => createRole(trx, ownerActor, { ...headOfYear, actions: ['support.open'] }))
    await run((trx) =>
      setWorkspaceRole(trx, ownerActor, { workspaceId: workspace.id, userId: member.userId, roleId: role.id }),
    )
    const readSeesReceipts = async () =>
      (
        await testDatabase.db
          .selectFrom('sync.room_reader')
          .select('sees_receipts')
          .where('room_id', '=', room.id)
          .where('user_id', '=', member.userId)
          .executeTakeFirstOrThrow()
      ).sees_receipts
    expect(await readSeesReceipts()).toBe(false)

    await run((trx) =>
      updateRole(trx, ownerActor, {
        ...headOfYear,
        roleId: role.id,
        actions: ['support.open', 'message.view_info_any'],
      }),
    )
    await refreshRoleHolders(testDatabase.db, role.id)

    expect(await readSeesReceipts()).toBe(true)
  })

  it('should refuse a member', async () => {
    const { workspace, ownerActor, addMember, reload } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })

    await expect(
      run(async (trx) => updateRoom(trx, await reload(member.actor), { roomId: room.id, name: 'Mine now' })),
    ).rejects.toThrow(ForbiddenError)
  })

  it('should hide the members of a broadcast room from each other, new ones too, and show them once everyone posts', async () => {
    const { workspace, owner, ownerActor, addMember } = await setUp()
    const [jane, sam] = await Promise.all([addMember(), addMember()])
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [jane.userId],
      postPermission: RoomPostPermission.admins,
    })
    const hiddenOf = async () =>
      Object.fromEntries(
        (
          await testDatabase.db
            .selectFrom('sync.room_member')
            .select(['user_id', 'hidden_from_members'])
            .where('room_id', '=', room.id)
            .execute()
        ).map((row) => [row.user_id, row.hidden_from_members]),
      )
    const eventCount = async () =>
      (await testDatabase.db.selectFrom('sync.room_event').select('id').where('room_id', '=', room.id).execute()).length

    await run((trx) => updateRoom(trx, ownerActor, { roomId: room.id, membersHidden: true }))
    const eventsBefore = await eventCount()
    await run((trx) => addRoomMembers(trx, ownerActor, { roomId: room.id, userIds: [sam.userId] }))

    expect(await hiddenOf()).toEqual({ [owner.id]: false, [jane.userId]: true, [sam.userId]: true })
    // Nobody is told Sam joined
    expect(await eventCount()).toBe(eventsBefore)

    await run((trx) => updateRoom(trx, ownerActor, { roomId: room.id, postPermission: RoomPostPermission.everyone }))

    expect(await hiddenOf()).toEqual({ [owner.id]: false, [jane.userId]: false, [sam.userId]: false })
    const listed = await testDatabase.db
      .selectFrom('sync.user_room')
      .select('members_hidden')
      .where('room_id', '=', room.id)
      .where('user_id', '=', jane.userId)
      .executeTakeFirstOrThrow()
    expect(listed.members_hidden).toBe(false)
  })

  it('should show a member who becomes a workspace admin to everyone in a room that hides members, and hide them again once they stop', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const jane = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [jane.userId],
      postPermission: RoomPostPermission.admins,
    })
    await run((trx) => updateRoom(trx, ownerActor, { roomId: room.id, membersHidden: true }))
    const janeOf = async () => {
      const [member, reader] = await Promise.all([
        testDatabase.db
          .selectFrom('sync.room_member')
          .select('hidden_from_members')
          .where('room_id', '=', room.id)
          .where('user_id', '=', jane.userId)
          .executeTakeFirstOrThrow(),
        testDatabase.db
          .selectFrom('sync.room_reader')
          .select('sees_members')
          .where('room_id', '=', room.id)
          .where('user_id', '=', jane.userId)
          .executeTakeFirst(),
      ])
      return { isHidden: member.hidden_from_members, seesMembers: reader?.sees_members ?? null }
    }

    expect(await janeOf()).toEqual({ isHidden: true, seesMembers: false })

    await run((trx) =>
      setWorkspaceRole(trx, ownerActor, { workspaceId: workspace.id, userId: jane.userId, role: WorkspaceRole.admin }),
    )

    // Her devices hold every room now, so she has no reader row
    expect(await janeOf()).toEqual({ isHidden: false, seesMembers: null })

    await run((trx) =>
      setWorkspaceRole(trx, ownerActor, { workspaceId: workspace.id, userId: jane.userId, role: WorkspaceRole.member }),
    )

    expect(await janeOf()).toEqual({ isHidden: true, seesMembers: false })
  })

  it('should refuse to hide the members of a room where everyone posts', async () => {
    const { workspace, ownerActor } = await setUp()
    const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })

    await expect(run((trx) => updateRoom(trx, ownerActor, { roomId: room.id, membersHidden: true }))).rejects.toThrow(
      ValidationError,
    )
  })

  it('should answer NotFoundError for a room that does not exist', async () => {
    const { ownerActor } = await setUp()

    await expect(
      run((trx) => updateRoom(trx, ownerActor, { roomId: crypto.randomUUID(), name: 'Nowhere' })),
    ).rejects.toThrow(NotFoundError)
  })
})

describe('addRoomMembers', () => {
  it('should let a room admin add someone they share another room with', async () => {
    const { workspace, ownerActor, addMember, reload } = await setUp()
    const roomAdmin = await addMember()
    const colleague = await addMember()
    await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [roomAdmin.userId, colleague.userId],
      name: 'Staff',
    })
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [roomAdmin.userId],
    })
    await run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: roomAdmin.userId, admin: true }))

    await run(async (trx) =>
      addRoomMembers(trx, await reload(roomAdmin.actor), { roomId: room.id, userIds: [colleague.userId] }),
    )

    expect((await readRoomState(testDatabase.db, room.id)).activeMemberIds).toContain(colleague.userId)
  })

  it('should refuse a room admin adding someone they share no room with, found by guessing an id', async () => {
    const { workspace, ownerActor, addMember, reload } = await setUp()
    const roomAdmin = await addMember()
    const stranger = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [roomAdmin.userId],
    })
    await run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: roomAdmin.userId, admin: true }))

    await expect(
      run(async (trx) =>
        addRoomMembers(trx, await reload(roomAdmin.actor), { roomId: room.id, userIds: [stranger.userId] }),
      ),
    ).rejects.toThrow(NotInWorkspaceError)
  })

  it('should let a workspace admin add anyone in the workspace', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const stranger = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })

    await run((trx) => addRoomMembers(trx, ownerActor, { roomId: room.id, userIds: [stranger.userId] }))

    expect((await readRoomState(testDatabase.db, room.id)).activeMemberIds).toContain(stranger.userId)
  })

  it('should refuse a member', async () => {
    const { workspace, ownerActor, addMember, reload } = await setUp()
    const member = await addMember()
    const other = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId, other.userId],
    })

    await expect(
      run(async (trx) => addRoomMembers(trx, await reload(member.actor), { roomId: room.id, userIds: [other.userId] })),
    ).rejects.toThrow(ForbiddenError)
  })
})

describe('removeRoomMember', () => {
  it('should take out someone who was added directly', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })

    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: member.userId }))

    expect((await readRoomState(testDatabase.db, room.id)).leftMemberIds).toContain(member.userId)
  })

  it('should write a line when someone is taken out, and none when it is done quietly', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const [loud, quiet] = await Promise.all([addMember(), addMember()])
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [loud.userId, quiet.userId],
    })
    const leftLinesOf = async (userId: string) =>
      (
        await testDatabase.db
          .selectFrom('sync.room_event')
          .select('id')
          .where('room_id', '=', room.id)
          .where('user_id', '=', userId)
          .where('type', '=', RoomEventType.memberLeft)
          .execute()
      ).length

    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: loud.userId }))
    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: quiet.userId, isQuiet: true }))

    expect(await leftLinesOf(loud.userId)).toBe(1)
    expect(await leftLinesOf(quiet.userId)).toBe(0)
    expect((await readRoomState(testDatabase.db, room.id)).leftMemberIds).toContain(quiet.userId)
  })

  it('should take away the lines saying someone joined when they are removed without trace, and keep what they wrote', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const [stays, goes] = await Promise.all([addMember(), addMember()])
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [stays.userId, goes.userId],
    })
    await postTestMessage(testDatabase.db, await loadActor(testDatabase.db, goes.userId), { roomId: room.id })
    const linesOf = async (userId: string) =>
      (
        await testDatabase.db
          .selectFrom('sync.room_event')
          .select('type')
          .where('room_id', '=', room.id)
          .where('user_id', '=', userId)
          .execute()
      ).map((event) => event.type)

    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: goes.userId, isQuiet: true }))

    const message = await testDatabase.db
      .selectFrom('sync.message')
      .select('id')
      .where('room_id', '=', room.id)
      .where('author_user_id', '=', goes.userId)
      .executeTakeFirst()
    const theirRoomRows = await Promise.all(
      (['sync.room_reader', 'sync.user_room'] as const).map(async (table) =>
        testDatabase.db
          .selectFrom(table)
          .select('room_id')
          .where('room_id', '=', room.id)
          .where('user_id', '=', goes.userId)
          .execute(),
      ),
    )
    expect(await linesOf(goes.userId)).toEqual([])
    expect(await linesOf(stays.userId)).toEqual([RoomEventType.memberJoined])
    expect(message).toBeDefined()
    expect(theirRoomRows).toEqual([[], []])
  })

  it('should take away the lines of every earlier stay, and write a fresh one when they come back', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })
    // From when they join, so they read the room by period
    const add = () =>
      run((trx) =>
        addRoomMembers(trx, ownerActor, {
          roomId: room.id,
          userIds: [member.userId],
          history: RoomHistory.fromJoining,
        }),
      )
    const linesOf = async () =>
      (
        await testDatabase.db
          .selectFrom('sync.room_event')
          .select('type')
          .where('room_id', '=', room.id)
          .where('user_id', '=', member.userId)
          .execute()
      ).map((event) => event.type)

    await add()
    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: member.userId }))
    await add()
    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: member.userId, isQuiet: true }))
    const afterRemoval = await linesOf()
    const periodsAfterRemoval = await testDatabase.db
      .selectFrom('sync.member_period')
      .select('room_period_id')
      .where('user_id', '=', member.userId)
      .execute()
    await add()

    expect(afterRemoval).toEqual([])
    expect(periodsAfterRemoval).toEqual([])
    expect(await linesOf()).toEqual([RoomEventType.memberJoined])
  })

  it('should refuse to take someone out of a workspace room on their own', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      audience: RoomAudience.workspace,
    })

    await expect(
      run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: member.userId })),
    ).rejects.toThrow(RoomMembershipLockedError)
  })

  it('should answer NotFoundError for someone who is not in the room', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })

    await expect(
      run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: member.userId })),
    ).rejects.toThrow(NotFoundError)
  })
})

describe('leaveRoom', () => {
  it('should let a member leave a room they were added to', async () => {
    const { workspace, ownerActor, addMember, reload } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })

    await run(async (trx) => leaveRoom(trx, await reload(member.actor), { roomId: room.id }))

    expect((await readRoomState(testDatabase.db, room.id)).leftMemberIds).toContain(member.userId)
  })

  it('should refuse to let a member leave a workspace room', async () => {
    const { workspace, ownerActor, addMember, reload } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      audience: RoomAudience.workspace,
    })

    await expect(run(async (trx) => leaveRoom(trx, await reload(member.actor), { roomId: room.id }))).rejects.toThrow(
      RoomMembershipLockedError,
    )
  })

  it('should refuse someone who is not in the room', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })

    await expect(run((trx) => leaveRoom(trx, member.actor, { roomId: room.id }))).rejects.toThrow(ForbiddenError)
  })
})

describe('setRoomAdmin', () => {
  it('should make a member a room admin, and a member again', async () => {
    const { workspace, ownerActor, addMember, reload } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })

    await run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: member.userId, admin: true }))
    expect((await reload(member.actor)).rooms.get(room.id)?.role).toBe(RoomRole.admin)

    await run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: member.userId, admin: false }))
    expect((await reload(member.actor)).rooms.get(room.id)?.role).toBe(RoomRole.member)
  })

  it('should keep a room admin in the room after the workspace source that brought them in goes', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      audience: RoomAudience.workspace,
    })

    await run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: member.userId, admin: true }))

    const sources = await testDatabase.db
      .selectFrom('app.room_member_source')
      .select(['source', 'role'])
      .where('room_id', '=', room.id)
      .where('user_id', '=', member.userId)
      .orderBy('source')
      .execute()
    expect(sources).toEqual([
      { source: 'direct', role: RoomRole.admin },
      { source: 'workspace', role: RoomRole.member },
    ])
  })

  it('should leave a workspace room member with no direct source when they are made a member', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      audience: RoomAudience.workspace,
    })

    await run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: member.userId, admin: false }))

    await expect(
      run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: member.userId })),
    ).rejects.toThrow(RoomMembershipLockedError)
  })

  it('should refuse a member', async () => {
    const { workspace, ownerActor, addMember, reload } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })

    await expect(
      run(async (trx) =>
        setRoomAdmin(trx, await reload(member.actor), { roomId: room.id, userId: member.userId, admin: true }),
      ),
    ).rejects.toThrow(ForbiddenError)
  })

  it('should answer NotFoundError for someone who is not in the room', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })

    await expect(
      run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: member.userId, admin: true })),
    ).rejects.toThrow(NotFoundError)
  })
})
