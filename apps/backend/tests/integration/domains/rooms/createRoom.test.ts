import { RoomRole, WorkspaceRole } from '@jalwa/shared/roles'
import { RoomAudience } from '@jalwa/shared/rooms'
import { describe, expect, it } from 'vitest'

import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import NotInWorkspaceError from '../../../../src/errors/NotInWorkspaceError.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import createTestUser from '../../../harness/factories/createTestUser.ts'
import readRoomState from '../../../harness/readRoomState.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('createRoom', () => {
  it('should make its creator its admin', async () => {
    const { workspace, owner, ownerActor } = await createTestOrganisation(testDatabase.db)

    const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.members).toEqual([expect.objectContaining({ user_id: owner.id, role: RoomRole.admin })])
  })

  it('should add the chosen members', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })

    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.members).toContainEqual(expect.objectContaining({ user_id: member.userId, role: RoomRole.member }))
  })

  it('should put a room with chosen members on the list of everyone who runs the workspace', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const admin = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })

    const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.userRooms).toContainEqual({ user_id: admin.userId, joined: false, name: room.name })
  })

  it('should put everyone in the workspace in a workspace room', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const members = await Promise.all(
      Array.from({ length: 3 }, () =>
        addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id }),
      ),
    )

    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      audience: RoomAudience.workspace,
    })

    const state = await readRoomState(testDatabase.db, room.id)
    for (const member of members) expect(state.activeMemberIds).toContain(member.userId)
  })

  it('should refuse someone who is not in the workspace', async () => {
    const { workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const outsider = await createTestUser(testDatabase.db)

    await expect(
      createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id, memberUserIds: [outsider.id] }),
    ).rejects.toThrow(NotInWorkspaceError)
  })

  it('should refuse a workspace member', async () => {
    const { organisation, workspace } = await createTestOrganisation(testDatabase.db)
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })

    await expect(createTestRoom(testDatabase.db, member.actor, { workspaceId: workspace.id })).rejects.toThrow(
      ForbiddenError,
    )
  })

  it('should let a workspace admin who is not an owner make a room', async () => {
    const { organisation, workspace } = await createTestOrganisation(testDatabase.db)
    const admin = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })

    const room = await createTestRoom(testDatabase.db, admin.actor, { workspaceId: workspace.id })

    expect((await readRoomState(testDatabase.db, room.id)).activeMemberIds).toContain(admin.userId)
  })

  it('should refuse a workspace in another organisation', async () => {
    const { ownerActor } = await createTestOrganisation(testDatabase.db)
    const other = await createTestOrganisation(testDatabase.db)

    await expect(createTestRoom(testDatabase.db, ownerActor, { workspaceId: other.workspace.id })).rejects.toThrow(
      ForbiddenError,
    )
  })
})
