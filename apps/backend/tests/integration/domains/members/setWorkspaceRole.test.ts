import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import createManagedAccount from '../../../../src/domains/members/createManagedAccount.ts'
import linkAccount from '../../../../src/domains/members/linkAccount.ts'
import setWorkspaceRole from '../../../../src/domains/members/setWorkspaceRole.ts'
import hidePerson from '../../../../src/domains/safety/hidePerson.ts'
import openSupportConversation from '../../../../src/domains/support/openSupportConversation.ts'
import CannotChangeOwnerRoleError from '../../../../src/errors/CannotChangeOwnerRoleError.ts'
import CannotRunWorkspaceError from '../../../../src/errors/CannotRunWorkspaceError.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import readRoomState from '../../../harness/readRoomState.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const { admin, member } = WorkspaceRole

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const setUp = async () => {
  const { organisation, workspace, owner, ownerActor } = await createTestOrganisation(testDatabase.db)
  const addMember = (role = member) =>
    addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id, role })
  const setRole = (userId: string, role: WorkspaceRole, as = ownerActor) =>
    run((trx) => setWorkspaceRole(trx, as, { workspaceId: workspace.id, userId, role }))
  // The role column apps from before roles were rows read, which follows the role
  const roleOf = async (userId: string) =>
    (
      await testDatabase.db
        .selectFrom('sync.workspace_member')
        .select('role')
        .where('workspace_id', '=', workspace.id)
        .where('user_id', '=', userId)
        .executeTakeFirst()
    )?.role
  const runsWorkspace = async (userId: string) =>
    (await testDatabase.db
      .selectFrom('sync.admin_workspace')
      .select('id')
      .where('user_id', '=', userId)
      .executeTakeFirst()) !== undefined
  return { workspace, owner, ownerActor, addMember, setRole, roleOf, runsWorkspace }
}

describe('setWorkspaceRole', () => {
  it('should let an admin make a member an admin, who then reads every room, and make them a member again', async () => {
    const { workspace, ownerActor, addMember, setRole, roleOf, runsWorkspace } = await setUp()
    const adam = await addMember(admin)
    const tara = await addMember()
    const joined = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [tara.userId],
    })
    const other = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })
    const roomsOf = async () => {
      const rows = await testDatabase.db
        .selectFrom('sync.user_room')
        .select('room_id')
        .where('user_id', '=', tara.userId)
        .execute()
      return rows.map((row) => row.room_id)
    }

    await setRole(tara.userId, admin, adam.actor)

    expect(await roleOf(tara.userId)).toBe(admin)
    expect(await runsWorkspace(tara.userId)).toBe(true)
    expect(await roomsOf()).toEqual(expect.arrayContaining([joined.id, other.id]))

    await setRole(tara.userId, member, adam.actor)

    expect(await roleOf(tara.userId)).toBe(member)
    expect(await runsWorkspace(tara.userId)).toBe(false)
    expect(await roomsOf()).toEqual([joined.id])
    expect((await readRoomState(testDatabase.db, joined.id)).activeMemberIds).toContain(tara.userId)
  })

  it('should take someone who stops being an admin out of the private conversations they answered', async () => {
    const { workspace, addMember, setRole } = await setUp()
    const adam = await addMember(admin)
    const sam = await addMember()
    const conversation = await run((trx) => openSupportConversation(trx, sam.actor, { workspaceId: workspace.id }))
    await postTestMessage(testDatabase.db, adam.actor, { roomId: conversation.id })
    expect((await readRoomState(testDatabase.db, conversation.id)).activeMemberIds).toContain(adam.userId)

    await setRole(adam.userId, member)

    expect((await readRoomState(testDatabase.db, conversation.id)).activeMemberIds).toEqual([sam.userId])
    const readers = await testDatabase.db
      .selectFrom('sync.room_reader')
      .select('user_id')
      .where('room_id', '=', conversation.id)
      .execute()
    expect(readers).toEqual([{ user_id: sam.userId }])
  })

  it('should refuse a member, changing your own role, and changing an owner', async () => {
    const { owner, addMember, setRole } = await setUp()
    const adam = await addMember(admin)
    const tara = await addMember()

    await expect(setRole(adam.userId, member, tara.actor)).rejects.toThrow(ForbiddenError)
    await expect(setRole(adam.userId, member, adam.actor)).rejects.toThrow(ForbiddenError)
    await expect(setRole(owner.id, member, adam.actor)).rejects.toThrow(CannotChangeOwnerRoleError)
  })

  it('should make a managed account an admin, and refuse a linked one', async () => {
    const { workspace, ownerActor, addMember, setRole, roleOf } = await setUp()
    const { userId: ali } = await run((trx) =>
      createManagedAccount(trx, ownerActor, { workspaceId: workspace.id, name: 'Ali', username: 'ali' }),
    )
    const linked = await addMember()
    const parent = await addMember()
    await run((trx) =>
      linkAccount(trx, ownerActor, {
        workspaceId: workspace.id,
        linkedUserId: linked.userId,
        mainUserId: parent.userId,
      }),
    )

    await setRole(ali, admin)
    await expect(setRole(linked.userId, admin)).rejects.toThrow(CannotRunWorkspaceError)
    expect(await roleOf(ali)).toBe(admin)
    expect(await roleOf(linked.userId)).toBe(member)
  })

  it('should never leave an admin linked when they are linked and made an admin at once', async () => {
    const { workspace, ownerActor, addMember, setRole } = await setUp()
    const parent = await addMember()

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const person = await addMember()
      await Promise.allSettled([
        setRole(person.userId, admin),
        run((trx) =>
          linkAccount(trx, ownerActor, {
            workspaceId: workspace.id,
            linkedUserId: person.userId,
            mainUserId: parent.userId,
          }),
        ),
      ])

      const row = await testDatabase.db
        .selectFrom('sync.workspace_member')
        .select(['role', 'linked_to_user_id'])
        .where('user_id', '=', person.userId)
        .executeTakeFirstOrThrow()
      expect(row.role === admin).toBe(row.linked_to_user_id === null)
    }
  })

  it('should refuse a post from someone who stopped being an admin after the request began', async () => {
    const { workspace, addMember, setRole } = await setUp()
    const adam = await addMember(admin)
    const sam = await addMember()
    const conversation = await run((trx) => openSupportConversation(trx, sam.actor, { workspaceId: workspace.id }))

    await setRole(adam.userId, member)

    // Their facts from before, as the request had loaded them
    await expect(postTestMessage(testDatabase.db, adam.actor, { roomId: conversation.id })).rejects.toThrow()
    expect((await readRoomState(testDatabase.db, conversation.id)).activeMemberIds).toEqual([sam.userId])
  })

  it('should show a new admin to people who hid them before', async () => {
    const { addMember, setRole } = await setUp()
    const sam = await addMember()
    const tara = await addMember()
    const id = makeKeyedId('hidden_person', sam.userId, tara.userId)
    await run((trx) => hidePerson(trx, sam.actor, { id, hiddenUserId: tara.userId }))

    await setRole(tara.userId, admin)

    const hidden = await testDatabase.db
      .selectFrom('sync.hidden_person')
      .select('id')
      .where('user_id', '=', sam.userId)
      .execute()
    expect(hidden).toEqual([])
  })
})
