import { MemberStatus, WorkspaceRole } from '@jalwa/shared/roles'
import { RoomAudience } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import listWorkspaceMembers from '../../../../src/domains/admin/listWorkspaceMembers.ts'
import addManagedAccountToWorkspace from '../../../../src/domains/members/addManagedAccountToWorkspace.ts'
import createManagedAccount from '../../../../src/domains/members/createManagedAccount.ts'
import linkAccount from '../../../../src/domains/members/linkAccount.ts'
import removeWorkspaceMember from '../../../../src/domains/members/removeWorkspaceMember.ts'
import createWorkspace from '../../../../src/domains/workspaces/createWorkspace.ts'
import AlreadyMemberError from '../../../../src/errors/AlreadyMemberError.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import MainAccountUnavailableError from '../../../../src/errors/MainAccountUnavailableError.ts'
import NotFoundError from '../../../../src/errors/NotFoundError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import readRoomState from '../../../harness/readRoomState.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

// Ali has an account in North. South has a room for everyone in it
const setUp = async () => {
  const { organisation, workspace: north, owner, ownerActor } = await createTestOrganisation(testDatabase.db)
  const south = await run((trx) =>
    createWorkspace(trx, ownerActor, { organisationId: organisation.id, name: 'South', timeZone: 'UTC' }),
  )
  const actor = await loadActor(testDatabase.db, owner.id)
  const southNews = await createTestRoom(testDatabase.db, actor, {
    workspaceId: south.id,
    memberUserIds: [],
    audience: RoomAudience.workspace,
  })
  const { userId: ali } = await run((trx) =>
    createManagedAccount(trx, actor, { workspaceId: north.id, name: 'Ali Khan', username: 'ali' }),
  )
  const addMember = (workspaceId: string, options: { role?: WorkspaceRole; expiresAt?: Date } = {}) =>
    addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId, ...options })
  const addToSouth = (userId = ali, as = actor) =>
    run((trx) => addManagedAccountToWorkspace(trx, as, { workspaceId: south.id, userId, fromWorkspaceId: north.id }))
  const link = (mainUserId: string, linkedUserId = ali) =>
    run((trx) => linkAccount(trx, actor, { workspaceId: north.id, linkedUserId, mainUserId }))
  const southMember = (userId: string) =>
    testDatabase.db
      .selectFrom('sync.workspace_member')
      .select(['role', 'linked_to_user_id', 'expires_at'])
      .where('workspace_id', '=', south.id)
      .where('user_id', '=', userId)
      .executeTakeFirst()
  return { organisation, north, south, southNews, actor, ali, addMember, addToSouth, link, southMember }
}

describe('addManagedAccountToWorkspace', () => {
  it('should put the account in the other workspace and its rooms for everyone, and keep it where it was', async () => {
    const { north, south, southNews, actor, ali, addToSouth, southMember } = await setUp()

    await addToSouth()

    expect(await southMember(ali)).toEqual({ role: WorkspaceRole.member, linked_to_user_id: null, expires_at: null })
    expect((await readRoomState(testDatabase.db, southNews.id)).activeMemberIds).toContain(ali)
    const people = await listWorkspaceMembers(testDatabase.db, actor, { workspaceId: north.id })
    expect(people.find((person) => person.id === ali)?.workspace_ids?.toSorted()).toEqual(
      [north.id, south.id].toSorted(),
    )
  })

  it('should change nothing when the same request arrives twice, and refuse one linked to someone else there', async () => {
    const { north, ali, addMember, addToSouth, link, southMember } = await setUp()
    await addToSouth()
    await addToSouth()

    const parent = await addMember(north.id)
    await link(parent.userId)

    await expect(addToSouth()).rejects.toThrow(AlreadyMemberError)
    expect(await southMember(ali)).toMatchObject({ linked_to_user_id: null })
    expect(await southMember(parent.userId)).toBeUndefined()
  })

  it('should bring a parent once when two of their children are added at the same time', async () => {
    const { north, actor, ali, addMember, addToSouth, link, southMember } = await setUp()
    const parent = await addMember(north.id)
    const { userId: maya } = await run((trx) =>
      createManagedAccount(trx, actor, { workspaceId: north.id, name: 'Maya Khan', username: 'maya' }),
    )
    await link(parent.userId)
    await link(parent.userId, maya)

    await Promise.all([addToSouth(ali), addToSouth(maya)])

    expect(await southMember(ali)).toMatchObject({ linked_to_user_id: parent.userId })
    expect(await southMember(maya)).toMatchObject({ linked_to_user_id: parent.userId })
  })

  it('should bring whoever looks after the account, linked there too, until the same day for a guest', async () => {
    const { north, southNews, ali, addMember, addToSouth, link, southMember } = await setUp()
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const parent = await addMember(north.id, { expiresAt })
    await link(parent.userId)

    await addToSouth()

    expect(await southMember(ali)).toMatchObject({ linked_to_user_id: parent.userId })
    expect(await southMember(parent.userId)).toMatchObject({ role: WorkspaceRole.member, expires_at: expiresAt })
    expect((await readRoomState(testDatabase.db, southNews.id)).activeMemberIds).toEqual(
      expect.arrayContaining([ali, parent.userId]),
    )
  })

  it('should link to whoever looks after the account when they are there already', async () => {
    const { organisation, north, south, ali, addMember, addToSouth, link, southMember } = await setUp()
    const parent = await addMember(north.id)
    await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: south.id,
      userId: parent.userId,
      role: WorkspaceRole.admin,
    })
    await link(parent.userId)

    await addToSouth()

    expect(await southMember(ali)).toMatchObject({ linked_to_user_id: parent.userId })
    expect(await southMember(parent.userId)).toMatchObject({ role: WorkspaceRole.admin })
  })

  it('should refuse a linked account whose main account has left, so it is never in a room without them', async () => {
    const { north, actor, ali, addMember, addToSouth, link, southMember } = await setUp()
    const parent = await addMember(north.id)
    await link(parent.userId)
    await run((trx) => removeWorkspaceMember(trx, actor, { workspaceId: north.id, userId: parent.userId }))

    await expect(addToSouth()).rejects.toThrow(MainAccountUnavailableError)
    expect(await southMember(ali)).toBeUndefined()
  })

  it('should refuse a linked account whose main account is suspended, or a guest whose time is up', async () => {
    const { organisation, north, ali, addMember, addToSouth, link, southMember } = await setUp()
    const parent = await addMember(north.id)
    await link(parent.userId)
    const setStatus = (status: MemberStatus) =>
      testDatabase.db
        .updateTable('sync.organisation_member')
        .set({ status })
        .where('organisation_id', '=', organisation.id)
        .where('user_id', '=', parent.userId)
        .execute()

    await setStatus(MemberStatus.suspended)
    await expect(addToSouth()).rejects.toThrow(MainAccountUnavailableError)

    await setStatus(MemberStatus.active)
    await testDatabase.db
      .updateTable('sync.workspace_member')
      .set({ expires_at: new Date(Date.now() - 1000) })
      .where('workspace_id', '=', north.id)
      .where('user_id', '=', parent.userId)
      .execute()
    await expect(addToSouth()).rejects.toThrow(MainAccountUnavailableError)
    expect(await southMember(ali)).toBeUndefined()
  })

  it('should refuse someone with their own email, who is invited instead', async () => {
    const { north, addMember, addToSouth } = await setUp()
    const member = await addMember(north.id)

    await expect(addToSouth(member.userId)).rejects.toThrow(NotFoundError)
  })

  it('should take an admin of both workspaces', async () => {
    const { organisation, north, south, ali, addMember, addToSouth } = await setUp()
    const northAdmin = await addMember(north.id, { role: WorkspaceRole.admin })
    const southAdmin = await addMember(south.id, { role: WorkspaceRole.admin })

    await expect(addToSouth(ali, northAdmin.actor)).rejects.toThrow(ForbiddenError)
    await expect(addToSouth(ali, southAdmin.actor)).rejects.toThrow(ForbiddenError)

    const both = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: south.id,
      userId: northAdmin.userId,
      role: WorkspaceRole.admin,
    })
    await addToSouth(ali, both.actor)
  })
})

describe('listWorkspaceMembers', () => {
  it('should name only the workspaces the admin runs too', async () => {
    const { north, ali, addMember, addToSouth } = await setUp()
    await addToSouth()
    const northAdmin = await addMember(north.id, { role: WorkspaceRole.admin })

    const people = await listWorkspaceMembers(testDatabase.db, northAdmin.actor, { workspaceId: north.id })

    expect(people.find((person) => person.id === ali)?.workspace_ids).toEqual([north.id])
  })
})
