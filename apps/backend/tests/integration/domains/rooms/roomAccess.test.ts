import { BuiltInRole, MemberStatus, RoomRole, WorkspaceRole } from '@jalwa/shared/roles'
import { RoomMemberSource } from '@jalwa/shared/rooms'
import { describe, expect, it } from 'vitest'

import projectRoomReaders from '../../../../src/domains/projections/projectRoomReaders.ts'
import projectUserRooms from '../../../../src/domains/projections/projectUserRooms.ts'
import builtInRoleId from '../../../../src/domains/roles/builtInRoleId.ts'
import grantRoomAccess from '../../../../src/domains/rooms/grantRoomAccess.ts'
import lockRoom from '../../../../src/domains/rooms/lockRoom.ts'
import reconcileRoomMembers from '../../../../src/domains/rooms/reconcileRoomMembers.ts'
import revokeRoomAccess from '../../../../src/domains/rooms/revokeRoomAccess.ts'
import refreshWorkspaceAccess from '../../../../src/domains/workspaces/refreshWorkspaceAccess.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import createTestUser from '../../../harness/factories/createTestUser.ts'
import readRoomState from '../../../harness/readRoomState.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const setUp = async () => {
  const { organisation, workspace, owner, ownerActor } = await createTestOrganisation(testDatabase.db)
  const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })
  const addMember = (overrides: { status?: MemberStatus; expiresAt?: Date | null; role?: WorkspaceRole } = {}) =>
    addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      ...overrides,
    })
  return { organisation, workspace, owner, ownerActor, room, addMember }
}

const grant = (roomId: string, userIds: string[], source = RoomMemberSource.direct, role?: RoomRole) =>
  testDatabase.db
    .transaction()
    .execute((trx) => grantRoomAccess(trx, { roomId, userIds, source, role, grantedByUserId: null }))

const revoke = (roomId: string, userIds: string[], source = RoomMemberSource.direct) =>
  testDatabase.db.transaction().execute((trx) => revokeRoomAccess(trx, { roomId, userIds, source }))

describe('grantRoomAccess', () => {
  it('should make a person a member, a reader and give them a joined room list entry', async () => {
    const { room, addMember } = await setUp()
    const member = await addMember()

    await grant(room.id, [member.userId])

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.activeMemberIds).toContain(member.userId)
    expect(state.readerIds).toContain(member.userId)
    expect(state.userRooms).toContainEqual({ user_id: member.userId, joined: true, name: 'Year 7' })
  })

  it('should copy the person name onto their member row', async () => {
    const { room, organisation, workspace } = await setUp()
    const user = await createTestUser(testDatabase.db, { name: 'Jane Smith', preferred_name: 'Jane' })
    await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      userId: user.id,
    })

    await grant(room.id, [user.id])

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.members.find((member) => member.user_id === user.id)?.name).toBe('Jane')
  })

  it('should give a workspace admin no reader row, since the workspace bucket carries every room', async () => {
    const { room, owner } = await setUp()

    const state = await readRoomState(testDatabase.db, room.id)

    expect(state.activeMemberIds).toContain(owner.id)
    expect(state.members.find((member) => member.user_id === owner.id)?.runs_workspace).toBe(true)
    expect(state.readerIds).not.toContain(owner.id)
  })

  it('should put every room on a workspace admin list, joined only where they are a member', async () => {
    const { room, addMember, organisation, workspace } = await setUp()
    const admin = await addMember({ role: WorkspaceRole.admin })

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.userRooms).toContainEqual({ user_id: admin.userId, joined: false, name: 'Year 7' })

    await grant(room.id, [admin.userId])
    const after = await readRoomState(testDatabase.db, room.id)
    expect(after.userRooms).toContainEqual({ user_id: admin.userId, joined: true, name: 'Year 7' })
    expect(organisation.id).toBeDefined()
    expect(workspace.id).toBeDefined()
  })

  it('should change nothing when the same access is granted twice', async () => {
    const { room, addMember } = await setUp()
    const member = await addMember()
    await grant(room.id, [member.userId])
    const before = await readRoomState(testDatabase.db, room.id)

    await grant(room.id, [member.userId])

    expect(await readRoomState(testDatabase.db, room.id)).toEqual(before)
  })

  it('should make someone a room admin when any of their sources does', async () => {
    const { room, addMember } = await setUp()
    const member = await addMember()

    await grant(room.id, [member.userId], RoomMemberSource.workspace)
    await grant(room.id, [member.userId], RoomMemberSource.direct, RoomRole.admin)

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.members.find((row) => row.user_id === member.userId)?.role).toBe(RoomRole.admin)
  })

  it('should keep out someone who is not in the workspace, even with a source', async () => {
    const { room } = await setUp()
    const outsider = await createTestUser(testDatabase.db)

    await grant(room.id, [outsider.id])

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.activeMemberIds).not.toContain(outsider.id)
    expect(state.userRooms.map((row) => row.user_id)).not.toContain(outsider.id)
  })

  it('should keep out a suspended member and a guest whose time is up', async () => {
    const { room, addMember } = await setUp()
    const suspended = await addMember({ status: MemberStatus.suspended })
    const expiredGuest = await addMember({ expiresAt: new Date(Date.now() - 1000) })

    await grant(room.id, [suspended.userId, expiredGuest.userId])

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.activeMemberIds).not.toContain(suspended.userId)
    expect(state.activeMemberIds).not.toContain(expiredGuest.userId)
  })

  it('should let grants to the same room run at once without losing any', async () => {
    const { room, addMember } = await setUp()
    const members = await Promise.all(Array.from({ length: 8 }, () => addMember()))

    await Promise.all(members.map((member) => grant(room.id, [member.userId])))

    const state = await readRoomState(testDatabase.db, room.id)
    for (const member of members) expect(state.activeMemberIds).toContain(member.userId)
  })
})

describe('revokeRoomAccess', () => {
  it('should keep a person who is still in the room another way', async () => {
    const { room, addMember } = await setUp()
    const member = await addMember()
    await grant(room.id, [member.userId], RoomMemberSource.direct)
    await grant(room.id, [member.userId], RoomMemberSource.workspace)

    await revoke(room.id, [member.userId], RoomMemberSource.direct)

    expect((await readRoomState(testDatabase.db, room.id)).activeMemberIds).toContain(member.userId)
  })

  it('should mark the member as left and remove their reader row and room list entry', async () => {
    const { room, addMember } = await setUp()
    const member = await addMember()
    await grant(room.id, [member.userId])

    await revoke(room.id, [member.userId])

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.leftMemberIds).toContain(member.userId)
    expect(state.readerIds).not.toContain(member.userId)
    expect(state.userRooms.map((row) => row.user_id)).not.toContain(member.userId)
  })

  it('should give someone who comes back their old row again', async () => {
    const { room, addMember } = await setUp()
    const member = await addMember()
    await grant(room.id, [member.userId])
    await revoke(room.id, [member.userId])

    await grant(room.id, [member.userId])

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.members.filter((row) => row.user_id === member.userId)).toHaveLength(1)
    expect(state.activeMemberIds).toContain(member.userId)
  })
})

describe('reconcileRoomMembers', () => {
  it('should bring back what a suspended member had once they are active again', async () => {
    const { room, addMember } = await setUp()
    const member = await addMember({ status: MemberStatus.suspended })
    await grant(room.id, [member.userId])

    await testDatabase.db
      .updateTable('sync.organisation_member')
      .set({ status: MemberStatus.active })
      .where('user_id', '=', member.userId)
      .execute()
    await testDatabase.db.transaction().execute(async (trx) => {
      await reconcileRoomMembers(trx, await lockRoom(trx, room.id), { userIds: [member.userId] })
    })

    expect((await readRoomState(testDatabase.db, room.id)).activeMemberIds).toContain(member.userId)
  })

  it('should rebuild every projected row from the sources alone', async () => {
    const { room, addMember } = await setUp()
    const members = await Promise.all([addMember(), addMember(), addMember({ role: WorkspaceRole.admin })])
    await grant(room.id, [members[0].userId, members[1].userId])
    await grant(room.id, [members[2].userId], RoomMemberSource.direct, RoomRole.admin)
    await revoke(room.id, [members[1].userId])
    const before = await readRoomState(testDatabase.db, room.id)

    await testDatabase.db.deleteFrom('sync.room_reader').where('room_id', '=', room.id).execute()
    await testDatabase.db.deleteFrom('sync.user_room').where('room_id', '=', room.id).execute()
    await testDatabase.db
      .updateTable('sync.room_member')
      .set({ role: RoomRole.member, name: 'wrong' })
      .where('room_id', '=', room.id)
      .execute()
    await testDatabase.db.transaction().execute(async (trx) => {
      await reconcileRoomMembers(trx, await lockRoom(trx, room.id))
      await projectRoomReaders(trx, { roomId: room.id })
      await projectUserRooms(trx, { roomId: room.id })
    })

    const after = await readRoomState(testDatabase.db, room.id)
    expect(after.activeMemberIds).toEqual(before.activeMemberIds)
    expect(after.leftMemberIds).toEqual(before.leftMemberIds)
    expect(after.readerIds).toEqual(before.readerIds)
    expect(after.userRooms).toEqual(before.userRooms)
    expect(after.members.map(({ user_id, role, name }) => ({ user_id, role, name }))).toEqual(
      before.members.map(({ user_id, role, name }) => ({ user_id, role, name })),
    )
  })
})

describe('refreshWorkspaceAccess', () => {
  it('should swap a promoted member reader rows for the workspace bucket, and every room on their list', async () => {
    const { room, addMember, organisation, workspace, ownerActor } = await setUp()
    const otherRoom = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id, name: 'Year 8' })
    const member = await addMember()
    await grant(room.id, [member.userId])

    await testDatabase.db
      .updateTable('sync.workspace_member')
      .set({ role_id: builtInRoleId(organisation.id, BuiltInRole.admin) })
      .where('user_id', '=', member.userId)
      .execute()
    await testDatabase.db
      .transaction()
      .execute((trx) => refreshWorkspaceAccess(trx, { workspaceId: workspace.id, userIds: [member.userId] }))

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.readerIds).not.toContain(member.userId)
    expect(state.members.find((row) => row.user_id === member.userId)?.runs_workspace).toBe(true)
    const otherState = await readRoomState(testDatabase.db, otherRoom.id)
    expect(otherState.userRooms).toContainEqual({ user_id: member.userId, joined: false, name: 'Year 8' })
  })

  it('should give a demoted admin reader rows back, and take away rooms they are not in', async () => {
    const { room, addMember, organisation, workspace, ownerActor } = await setUp()
    const otherRoom = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id, name: 'Year 8' })
    const admin = await addMember({ role: WorkspaceRole.admin })
    await grant(room.id, [admin.userId])

    await testDatabase.db
      .updateTable('sync.workspace_member')
      .set({ role_id: builtInRoleId(organisation.id, BuiltInRole.member) })
      .where('user_id', '=', admin.userId)
      .execute()
    await testDatabase.db
      .transaction()
      .execute((trx) => refreshWorkspaceAccess(trx, { workspaceId: workspace.id, userIds: [admin.userId] }))

    expect((await readRoomState(testDatabase.db, room.id)).readerIds).toContain(admin.userId)
    const otherState = await readRoomState(testDatabase.db, otherRoom.id)
    expect(otherState.userRooms.map((row) => row.user_id)).not.toContain(admin.userId)
  })
})

describe('room events', () => {
  const readEvents = (roomId: string) =>
    testDatabase.db
      .selectFrom('sync.room_event')
      .select(['type', 'user_id', 'seq'])
      .where('room_id', '=', roomId)
      .orderBy('seq')
      .execute()

  it('should write a joined line for each person added and a left line for each who goes, in seq order', async () => {
    const { room, owner, addMember } = await setUp()
    const member = await addMember()

    await grant(room.id, [member.userId])
    await revoke(room.id, [member.userId])
    await grant(room.id, [member.userId])

    expect(await readEvents(room.id)).toEqual([
      { type: 'member_joined', user_id: owner.id, seq: 1 },
      { type: 'member_joined', user_id: member.userId, seq: 2 },
      { type: 'member_left', user_id: member.userId, seq: 3 },
      { type: 'member_joined', user_id: member.userId, seq: 4 },
    ])
  })

  it('should write nothing when access is granted to someone already in the room', async () => {
    const { room, addMember } = await setUp()
    const member = await addMember()
    await grant(room.id, [member.userId])
    const before = await readEvents(room.id)

    await grant(room.id, [member.userId], RoomMemberSource.workspace)

    expect(await readEvents(room.id)).toEqual(before)
  })

  it('should write no joined line for an admin who is in the room only because they posted', async () => {
    const { room, addMember } = await setUp()
    const admin = await addMember({ role: WorkspaceRole.admin })
    const before = await readEvents(room.id)

    await grant(room.id, [admin.userId], RoomMemberSource.posted)

    expect((await readRoomState(testDatabase.db, room.id)).activeMemberIds).toContain(admin.userId)
    expect(await readEvents(room.id)).toEqual(before)
  })
})
