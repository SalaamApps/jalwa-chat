import { WorkspaceRole } from '@jalwa/shared/roles'
import { RoomAudience, RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import linkAccount from '../../../../src/domains/members/linkAccount.ts'
import addOwner from '../../../../src/domains/organisations/addOwner.ts'
import removeWorkspaceMember from '../../../../src/domains/members/removeWorkspaceMember.ts'
import setMemberSuspended from '../../../../src/domains/members/setMemberSuspended.ts'
import grantRoomAccess from '../../../../src/domains/rooms/grantRoomAccess.ts'
import createWorkspace from '../../../../src/domains/workspaces/createWorkspace.ts'
import CannotRemoveOwnerError from '../../../../src/errors/CannotRemoveOwnerError.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import NotFoundError from '../../../../src/errors/NotFoundError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import readRoomState from '../../../harness/readRoomState.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const setUp = async () => {
  const created = await createTestOrganisation(testDatabase.db)
  const addMember = (role = WorkspaceRole.member, workspaceId = created.workspace.id) =>
    addTestWorkspaceMember(testDatabase.db, { organisationId: created.organisation.id, workspaceId, role })
  return { ...created, addMember }
}

const countOrganisationMemberships = async (organisationId: string, userId: string) =>
  (
    await testDatabase.db
      .selectFrom('sync.organisation_member')
      .select('id')
      .where('organisation_id', '=', organisationId)
      .where('user_id', '=', userId)
      .execute()
  ).length

describe('removeWorkspaceMember', () => {
  it('should take the person out of the workspace and every room in it', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })

    await run((trx) => removeWorkspaceMember(trx, ownerActor, { workspaceId: workspace.id, userId: member.userId }))

    expect((await loadActor(testDatabase.db, member.userId)).workspaces.has(workspace.id)).toBe(false)
    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.leftMemberIds).toContain(member.userId)
    expect(state.userRooms.map((row) => row.user_id)).not.toContain(member.userId)
  })

  it('should end the organisation membership with the last workspace, and keep it while another remains', async () => {
    const { organisation, workspace, ownerActor, addMember } = await setUp()
    const second = await run((trx) =>
      createWorkspace(trx, ownerActor, { organisationId: organisation.id, name: 'Second', timeZone: 'UTC' }),
    )
    const member = await addMember()
    await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: second.id,
      userId: member.userId,
    })

    await run((trx) => removeWorkspaceMember(trx, ownerActor, { workspaceId: workspace.id, userId: member.userId }))
    expect(await countOrganisationMemberships(organisation.id, member.userId)).toBe(1)

    const refreshedOwner = await loadActor(testDatabase.db, ownerActor.userId)
    await run((trx) => removeWorkspaceMember(trx, refreshedOwner, { workspaceId: second.id, userId: member.userId }))
    expect(await countOrganisationMemberships(organisation.id, member.userId)).toBe(0)
  })

  it('should take the linked accounts out of the same rooms', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const pupil = await addMember()
    const parent = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [pupil.userId],
    })
    await run((trx) =>
      linkAccount(trx, ownerActor, {
        workspaceId: workspace.id,
        linkedUserId: pupil.userId,
        mainUserId: parent.userId,
      }),
    )

    await run((trx) => removeWorkspaceMember(trx, ownerActor, { workspaceId: workspace.id, userId: parent.userId }))

    expect((await readRoomState(testDatabase.db, room.id)).leftMemberIds).toEqual(
      expect.arrayContaining([pupil.userId, parent.userId]),
    )
  })

  it('should give a returning member only what they are given again', async () => {
    const { organisation, workspace, ownerActor, addMember } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })
    await run((trx) => removeWorkspaceMember(trx, ownerActor, { workspaceId: workspace.id, userId: member.userId }))

    await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      userId: member.userId,
    })

    expect((await readRoomState(testDatabase.db, room.id)).activeMemberIds).not.toContain(member.userId)
  })

  it('should refuse to remove an owner', async () => {
    const { workspace, owner, ownerActor, addMember } = await setUp()
    const admin = await addMember(WorkspaceRole.admin)
    expect(ownerActor).toBeDefined()

    await expect(
      run((trx) => removeWorkspaceMember(trx, admin.actor, { workspaceId: workspace.id, userId: owner.id })),
    ).rejects.toThrow(CannotRemoveOwnerError)
  })

  it('should refuse a member', async () => {
    const { workspace, addMember } = await setUp()
    const member = await addMember()
    const other = await addMember()

    await expect(
      run((trx) => removeWorkspaceMember(trx, member.actor, { workspaceId: workspace.id, userId: other.userId })),
    ).rejects.toThrow(ForbiddenError)
  })

  it('should answer NotFoundError for someone not in the workspace', async () => {
    const { workspace, ownerActor } = await setUp()

    await expect(
      run((trx) => removeWorkspaceMember(trx, ownerActor, { workspaceId: workspace.id, userId: crypto.randomUUID() })),
    ).rejects.toThrow(NotFoundError)
  })
})

describe('setMemberSuspended', () => {
  it('should remove every projected row and bring them back when let back in', async () => {
    const { organisation, workspace, ownerActor, addMember } = await setUp()
    const member = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })
    const everyone = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      audience: RoomAudience.workspace,
      name: 'Everyone',
    })

    await run((trx) =>
      setMemberSuspended(trx, ownerActor, { organisationId: organisation.id, userId: member.userId, suspended: true }),
    )

    for (const roomId of [room.id, everyone.id]) {
      const state = await readRoomState(testDatabase.db, roomId)
      expect(state.activeMemberIds).not.toContain(member.userId)
      expect(state.readerIds).not.toContain(member.userId)
      expect(state.userRooms.map((row) => row.user_id)).not.toContain(member.userId)
    }

    await run((trx) =>
      setMemberSuspended(trx, ownerActor, { organisationId: organisation.id, userId: member.userId, suspended: false }),
    )

    for (const roomId of [room.id, everyone.id]) {
      expect((await readRoomState(testDatabase.db, roomId)).activeMemberIds).toContain(member.userId)
    }
  })

  it('should remove a suspended admin admin_workspace row', async () => {
    const { organisation, ownerActor, addMember } = await setUp()
    const admin = await addMember(WorkspaceRole.admin)

    await run((trx) =>
      setMemberSuspended(trx, ownerActor, { organisationId: organisation.id, userId: admin.userId, suspended: true }),
    )

    const rows = await testDatabase.db
      .selectFrom('sync.admin_workspace')
      .select('id')
      .where('user_id', '=', admin.userId)
      .execute()
    expect(rows).toEqual([])
  })

  it('should keep a member out of a room granted to them while they are being suspended', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const { organisation, workspace, ownerActor, addMember } = await setUp()
      const member = await addMember()
      const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })

      await Promise.all([
        run((trx) =>
          grantRoomAccess(trx, {
            roomId: room.id,
            userIds: [member.userId],
            source: RoomMemberSource.direct,
            grantedByUserId: null,
          }),
        ),
        run((trx) =>
          setMemberSuspended(trx, ownerActor, {
            organisationId: organisation.id,
            userId: member.userId,
            suspended: true,
          }),
        ),
      ])

      expect((await readRoomState(testDatabase.db, room.id)).activeMemberIds).not.toContain(member.userId)
    }
  })

  it('should refuse to suspend an owner', async () => {
    const { organisation, ownerActor, addMember } = await setUp()
    const member = await addMember()
    await run((trx) => addOwner(trx, ownerActor, { organisationId: organisation.id, userId: member.userId }))

    await expect(
      run((trx) =>
        setMemberSuspended(trx, ownerActor, {
          organisationId: organisation.id,
          userId: member.userId,
          suspended: true,
        }),
      ),
    ).rejects.toThrow(NotFoundError)
  })

  it('should not keep a main account in a room through a suspended linked account', async () => {
    const { organisation, workspace, ownerActor, addMember } = await setUp()
    const pupil = await addMember()
    const parent = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [pupil.userId],
    })
    await run((trx) =>
      linkAccount(trx, ownerActor, {
        workspaceId: workspace.id,
        linkedUserId: pupil.userId,
        mainUserId: parent.userId,
      }),
    )

    await run((trx) =>
      setMemberSuspended(trx, ownerActor, { organisationId: organisation.id, userId: pupil.userId, suspended: true }),
    )

    expect((await readRoomState(testDatabase.db, room.id)).activeMemberIds).not.toContain(parent.userId)
  })

  it('should refuse a workspace admin who is not an owner, and an owner suspending themselves', async () => {
    const { organisation, owner, ownerActor, addMember } = await setUp()
    const admin = await addMember(WorkspaceRole.admin)
    const member = await addMember()

    await expect(
      run((trx) =>
        setMemberSuspended(trx, admin.actor, {
          organisationId: organisation.id,
          userId: member.userId,
          suspended: true,
        }),
      ),
    ).rejects.toThrow(ForbiddenError)
    await expect(
      run((trx) =>
        setMemberSuspended(trx, ownerActor, { organisationId: organisation.id, userId: owner.id, suspended: true }),
      ),
    ).rejects.toThrow(ForbiddenError)
  })

  it('should take the main account out of the rooms of a linked account that is removed', async () => {
    const { workspace, ownerActor, addMember } = await setUp()
    const pupil = await addMember()
    const parent = await addMember()
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [pupil.userId],
    })
    await run((trx) =>
      linkAccount(trx, ownerActor, {
        workspaceId: workspace.id,
        linkedUserId: pupil.userId,
        mainUserId: parent.userId,
      }),
    )

    await run((trx) => removeWorkspaceMember(trx, ownerActor, { workspaceId: workspace.id, userId: pupil.userId }))

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.leftMemberIds).toEqual(expect.arrayContaining([pupil.userId, parent.userId]))
    const sources = await testDatabase.db
      .selectFrom('app.room_member_source')
      .select('user_id')
      .where('room_id', '=', room.id)
      .where('user_id', '=', parent.userId)
      .execute()
    expect(sources).toEqual([])
  })

  it('should leave nobody in a room when access is granted while they are being removed', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const { workspace, ownerActor, addMember } = await setUp()
      const member = await addMember()
      const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })

      await Promise.allSettled([
        run((trx) =>
          grantRoomAccess(trx, {
            roomId: room.id,
            userIds: [member.userId],
            source: RoomMemberSource.direct,
            grantedByUserId: null,
          }),
        ),
        run((trx) => removeWorkspaceMember(trx, ownerActor, { workspaceId: workspace.id, userId: member.userId })),
      ])

      const state = await readRoomState(testDatabase.db, room.id)
      const stillInWorkspace = (await loadActor(testDatabase.db, member.userId)).workspaces.has(workspace.id)
      expect(state.activeMemberIds.includes(member.userId)).toBe(stillInWorkspace)
    }
  })
})
