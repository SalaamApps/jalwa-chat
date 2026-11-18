import { MemberStatus, WorkspaceRole } from '@jalwa/shared/roles'
import { RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import linkAccount from '../../../../src/domains/members/linkAccount.ts'
import reconcileRoomsOf from '../../../../src/domains/members/reconcileRoomsOf.ts'
import unlinkAccount from '../../../../src/domains/members/unlinkAccount.ts'
import addRoomMembers from '../../../../src/domains/rooms/addRoomMembers.ts'
import removeRoomMember from '../../../../src/domains/rooms/removeRoomMember.ts'
import revokeRoomAccess from '../../../../src/domains/rooms/revokeRoomAccess.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import InvalidLinkError from '../../../../src/errors/InvalidLinkError.ts'
import NotInWorkspaceError from '../../../../src/errors/NotInWorkspaceError.ts'
import RoomMembershipLockedError from '../../../../src/errors/RoomMembershipLockedError.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import readRoomState from '../../../harness/readRoomState.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const setUp = async () => {
  const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
  const addMember = (overrides: { status?: MemberStatus; role?: WorkspaceRole } = {}) =>
    addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      ...overrides,
    })
  const pupil = await addMember()
  const parent = await addMember()
  const link = (linkedUserId = pupil.userId, mainUserId = parent.userId) =>
    run((trx) => linkAccount(trx, ownerActor, { workspaceId: workspace.id, linkedUserId, mainUserId }))
  const createRoom = (memberUserIds: string[], name = 'Year 7') =>
    createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id, memberUserIds, name })
  return { organisation, workspace, ownerActor, addMember, pupil, parent, link, createRoom }
}

describe('linkAccount', () => {
  it('should add the main account to every room the linked account is in', async () => {
    const { pupil, parent, link, createRoom } = await setUp()
    const first = await createRoom([pupil.userId], 'Maths')
    const second = await createRoom([pupil.userId], 'Art')

    await link()

    for (const room of [first, second]) {
      expect((await readRoomState(testDatabase.db, room.id)).activeMemberIds).toContain(parent.userId)
    }
  })

  it('should add the main account to a room the linked account joins later', async () => {
    const { ownerActor, pupil, parent, link, createRoom } = await setUp()
    await link()
    const room = await createRoom([])

    await run((trx) => addRoomMembers(trx, ownerActor, { roomId: room.id, userIds: [pupil.userId] }))

    expect((await readRoomState(testDatabase.db, room.id)).activeMemberIds).toContain(parent.userId)
  })

  it('should keep the main account in the room while the linked account is in it', async () => {
    const { pupil, parent, link, createRoom } = await setUp()
    const room = await createRoom([pupil.userId, parent.userId])
    await link()

    await run((trx) =>
      revokeRoomAccess(trx, { roomId: room.id, userIds: [parent.userId], source: RoomMemberSource.direct }),
    )

    expect((await readRoomState(testDatabase.db, room.id)).activeMemberIds).toContain(parent.userId)
  })

  it('should refuse to take the main account out on its own while the linked account is in the room', async () => {
    const { ownerActor, pupil, parent, link, createRoom } = await setUp()
    const room = await createRoom([pupil.userId])
    await link()

    await expect(
      run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: parent.userId })),
    ).rejects.toThrow(RoomMembershipLockedError)
  })

  it('should take the main account out when the linked account leaves', async () => {
    const { ownerActor, pupil, parent, link, createRoom } = await setUp()
    const room = await createRoom([pupil.userId])
    await link()

    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: pupil.userId }))

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.leftMemberIds).toEqual(expect.arrayContaining([pupil.userId, parent.userId]))
  })

  it('should keep the main account in while a second linked account is still in the room', async () => {
    const { ownerActor, addMember, pupil, parent, link, createRoom } = await setUp()
    const sibling = await addMember()
    const room = await createRoom([pupil.userId, sibling.userId])
    await link(pupil.userId, parent.userId)
    await link(sibling.userId, parent.userId)

    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: pupil.userId }))

    expect((await readRoomState(testDatabase.db, room.id)).activeMemberIds).toContain(parent.userId)
  })

  it('should keep the linked account out of rooms while its main account is suspended', async () => {
    const { organisation, workspace, pupil, parent, link, createRoom } = await setUp()
    const room = await createRoom([pupil.userId])
    await link()

    await testDatabase.db
      .updateTable('sync.organisation_member')
      .set({ status: MemberStatus.suspended })
      .where('organisation_id', '=', organisation.id)
      .where('user_id', '=', parent.userId)
      .execute()
    await run((trx) => reconcileRoomsOf(trx, { workspaceId: workspace.id, userIds: [parent.userId] }))

    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.activeMemberIds).not.toContain(pupil.userId)
    expect(state.activeMemberIds).not.toContain(parent.userId)
  })

  it('should change nothing when the same link is made twice', async () => {
    const { pupil, link, createRoom } = await setUp()
    const room = await createRoom([pupil.userId])
    await link()
    const before = await readRoomState(testDatabase.db, room.id)

    await link()

    expect(await readRoomState(testDatabase.db, room.id)).toEqual(before)
  })

  it('should refuse a chain of links, a second main account and linking an account to itself', async () => {
    const { addMember, pupil, parent, link } = await setUp()
    const grandparent = await addMember()
    const otherParent = await addMember()
    await link()

    await expect(link(parent.userId, grandparent.userId)).rejects.toThrow(InvalidLinkError)
    await expect(link(pupil.userId, otherParent.userId)).rejects.toThrow(InvalidLinkError)
    await expect(link(grandparent.userId, pupil.userId)).rejects.toThrow(InvalidLinkError)
    await expect(link(grandparent.userId, grandparent.userId)).rejects.toThrow(InvalidLinkError)
  })

  it('should refuse linking someone who runs the workspace, since they read every room', async () => {
    const { addMember, parent, link } = await setUp()
    const admin = await addMember({ role: WorkspaceRole.admin })

    await expect(link(admin.userId, parent.userId)).rejects.toThrow(InvalidLinkError)
  })

  it('should refuse someone who is not in the workspace', async () => {
    const { pupil, link } = await setUp()
    const outsider = await createTestOrganisation(testDatabase.db)

    await expect(link(pupil.userId, outsider.owner.id)).rejects.toThrow(NotInWorkspaceError)
  })

  it('should refuse a workspace member', async () => {
    const { workspace, addMember, pupil, parent } = await setUp()
    const member = await addMember()

    await expect(
      run((trx) =>
        linkAccount(trx, member.actor, {
          workspaceId: workspace.id,
          linkedUserId: pupil.userId,
          mainUserId: parent.userId,
        }),
      ),
    ).rejects.toThrow(ForbiddenError)
  })
})

describe('unlinkAccount', () => {
  it('should take the main account out of rooms it was in only through the link', async () => {
    const { workspace, ownerActor, pupil, parent, link, createRoom } = await setUp()
    const linkedOnlyRoom = await createRoom([pupil.userId], 'Linked only')
    const bothRoom = await createRoom([pupil.userId, parent.userId], 'Both')
    await link()

    await run((trx) => unlinkAccount(trx, ownerActor, { workspaceId: workspace.id, linkedUserId: pupil.userId }))

    const linkedOnly = await readRoomState(testDatabase.db, linkedOnlyRoom.id)
    expect(linkedOnly.activeMemberIds).toContain(pupil.userId)
    expect(linkedOnly.leftMemberIds).toContain(parent.userId)
    expect((await readRoomState(testDatabase.db, bothRoom.id)).activeMemberIds).toContain(parent.userId)
  })
})

describe('room_member_linked_account_has_main', () => {
  it('should refuse a commit that leaves a linked account in a room without its main account', async () => {
    const { pupil, parent, link, createRoom } = await setUp()
    const room = await createRoom([pupil.userId])
    await link()

    await expect(
      testDatabase.db
        .updateTable('sync.room_member')
        .set({ left_at: new Date() })
        .where('room_id', '=', room.id)
        .where('user_id', '=', parent.userId)
        .execute(),
    ).rejects.toThrow(/while a linked account is in it/)
  })
})
