import { LabelAppliesTo, LabelAudience } from '@jalwa/shared/labels'
import { BuiltInRole, WorkspaceRole } from '@jalwa/shared/roles'
import { RoomAudience, RoomPostPermission } from '@jalwa/shared/rooms'
import can from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import listWorkspaceMembers from '../../../../src/domains/admin/listWorkspaceMembers.ts'
import listMemberDevices from '../../../../src/domains/admin/listMemberDevices.ts'
import listWorkspaceActivity from '../../../../src/domains/admin/listWorkspaceActivity.ts'
import listArchive from '../../../../src/domains/archive/listArchive.ts'
import exportMembersCsv from '../../../../src/domains/imports/exportMembersCsv.ts'
import addRoomPersonLabel from '../../../../src/domains/labels/addRoomPersonLabel.ts'
import createLabel from '../../../../src/domains/labels/createLabel.ts'
import setPersonLabels from '../../../../src/domains/labels/setPersonLabels.ts'
import createManagedAccount from '../../../../src/domains/members/createManagedAccount.ts'
import resetManagedPassword from '../../../../src/domains/members/resetManagedPassword.ts'
import addRoomMembers from '../../../../src/domains/rooms/addRoomMembers.ts'
import deleteMessage from '../../../../src/domains/messages/deleteMessage.ts'
import removeWorkspaceMember from '../../../../src/domains/members/removeWorkspaceMember.ts'
import projectWorkspaceRoles from '../../../../src/domains/projections/projectWorkspaceRoles.ts'
import createRoom from '../../../../src/domains/rooms/createRoom.ts'
import updateRoom from '../../../../src/domains/rooms/updateRoom.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import NotFoundError from '../../../../src/errors/NotFoundError.ts'
import NotInWorkspaceError from '../../../../src/errors/NotInWorkspaceError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
  testDatabase.db.transaction().execute(action)

/**
 * Hana manages, and shares Year 8 with Mo. Sam is in another room only, so Hana can't see him. Olivia owns the
 * organisation.
 */
const setUp = async () => {
  const { organisation, workspace, owner, ownerActor } = await createTestOrganisation(testDatabase.db)
  const add = (builtInRole = BuiltInRole.member) =>
    addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id, builtInRole })
  const hana = await add(BuiltInRole.manager)
  const mo = await add()
  const sam = await add()
  const year8 = await createTestRoom(testDatabase.db, ownerActor, {
    workspaceId: workspace.id,
    name: 'Year 8',
    memberUserIds: [hana.userId, mo.userId],
  })
  const science = await createTestRoom(testDatabase.db, ownerActor, {
    workspaceId: workspace.id,
    name: 'Science',
    memberUserIds: [sam.userId],
  })
  const hanaActor = await loadActor(testDatabase.db, hana.userId)
  return { organisation, workspace, owner, ownerActor, hana, hanaActor, mo, sam, year8, science }
}

describe('the manager', () => {
  it('should list only the people they share a room with, the owners, and themselves', async () => {
    const { workspace, owner, hana, hanaActor, mo } = await setUp()

    const members = await listWorkspaceMembers(testDatabase.db, hanaActor, { workspaceId: workspace.id })

    expect(members.map((member) => member.id).toSorted()).toEqual([owner.id, hana.userId, mo.userId].toSorted())
    expect(members.find((member) => member.id === hana.userId)?.role_name).toBe('Manager')
  })

  it('should make a room with the people they can see, and nobody else', async () => {
    const { workspace, owner, hanaActor, mo, sam } = await setUp()
    const make = (memberUserIds: string[], audience = RoomAudience.selected) =>
      run((trx) =>
        createRoom(trx, hanaActor, {
          workspaceId: workspace.id,
          name: 'Trip',
          audience,
          postPermission: RoomPostPermission.everyone,
          memberUserIds,
        }),
      )

    await expect(make([mo.userId, owner.id])).resolves.toBeDefined()
    await expect(make([sam.userId])).rejects.toBeInstanceOf(NotInWorkspaceError)
    await expect(make([], RoomAudience.workspace)).rejects.toBeInstanceOf(ForbiddenError)
  })

  it('should run the rooms they are in as a room admin, and no others', async () => {
    const { organisation, workspace, hana, hanaActor, year8, science } = await setUp()
    const target = (roomId: string) =>
      ({ type: 'room', organisationId: organisation.id, workspaceId: workspace.id, roomId }) as const

    expect(can(hanaActor, 'room.add_member', target(year8.id))).toBe(true)
    expect(can(hanaActor, 'message.delete_any', target(year8.id))).toBe(true)
    expect(can(hanaActor, 'room.read', target(science.id))).toBe(false)

    // Sees the members of a room that hides them, and reads every reply to its tasks, as its admins do
    await run((trx) =>
      updateRoom(trx, hanaActor, { roomId: year8.id, postPermission: RoomPostPermission.admins, membersHidden: true }),
    )
    const membership = await testDatabase.db
      .selectFrom('sync.room_member')
      .select('hidden_from_members')
      .where('room_id', '=', year8.id)
      .where('user_id', '=', hana.userId)
      .executeTakeFirstOrThrow()
    expect(membership.hidden_from_members).toBe(false)
    const adminRoom = await testDatabase.db
      .selectFrom('sync.admin_room')
      .select('id')
      .where('room_id', '=', year8.id)
      .where('user_id', '=', hana.userId)
      .executeTakeFirst()
    expect(adminRoom).toBeDefined()
  })

  it('should read the archive of the rooms they are in only', async () => {
    const { workspace, ownerActor, hanaActor, year8, science } = await setUp()
    // The archive keeps what a message said before it was deleted
    for (const roomId of [year8.id, science.id]) {
      const message = await postTestMessage(testDatabase.db, ownerActor, { roomId })
      await run((trx) => deleteMessage(trx, ownerActor, { messageId: message.id }))
    }

    const entries = await listArchive(testDatabase.db, hanaActor, { workspaceId: workspace.id })

    expect(entries.length).toBeGreaterThan(0)
    expect(entries.every((entry) => entry.room_id === year8.id)).toBe(true)
  })

  it('should act only on the people they can see, given an action on people', async () => {
    const { organisation, workspace, hana, mo, sam } = await setUp()
    await giveManager(organisation.id, ['member.list', 'member.remove'])
    const hanaActor = await loadActor(testDatabase.db, hana.userId)
    const remove = (userId: string) =>
      run((trx) => removeWorkspaceMember(trx, hanaActor, { workspaceId: workspace.id, userId }))

    await expect(remove(sam.userId)).rejects.toBeInstanceOf(NotFoundError)
    await expect(remove(mo.userId)).resolves.toBeUndefined()
  })

  it('should show as a standard user to apps from before roles were rows', async () => {
    const { workspace, hana } = await setUp()

    const membership = await testDatabase.db
      .selectFrom('sync.workspace_member')
      .select('role')
      .where('workspace_id', '=', workspace.id)
      .where('user_id', '=', hana.userId)
      .executeTakeFirstOrThrow()

    expect(membership.role).toBe(WorkspaceRole.member)
  })

  it('should export only the people they can see, without labels for admins only', async () => {
    const { organisation, workspace, ownerActor, hanaActor, mo, sam } = await setUp()
    const label = (name: string, audience: LabelAudience) =>
      run((trx) =>
        createLabel(trx, ownerActor, {
          organisationId: organisation.id,
          workspaceId: workspace.id,
          appliesTo: LabelAppliesTo.people,
          name,
          audience,
        }),
      )
    const tutor = await label('Tutor', LabelAudience.everyone)
    const concern = await label('Concern', LabelAudience.admins)
    for (const userId of [mo.userId, sam.userId]) {
      await run((trx) =>
        setPersonLabels(trx, ownerActor, { workspaceId: workspace.id, userId, labelIds: [tutor.id, concern.id] }),
      )
    }

    const csv = await exportMembersCsv(testDatabase.db, hanaActor, { workspaceId: workspace.id })
    const members = await listWorkspaceMembers(testDatabase.db, hanaActor, { workspaceId: workspace.id })

    expect(csv).toContain('Tutor')
    expect(csv).not.toContain('Concern')
    expect(csv).not.toContain('Science')
    expect(members.find((member) => member.id === mo.userId)?.label_ids).toEqual([tutor.id])
    await expect(
      listMemberDevices(testDatabase.db, hanaActor, { workspaceId: workspace.id, userId: sam.userId }),
    ).rejects.toBeInstanceOf(NotFoundError)
  })

  it('should read activity about the people they can see and in their rooms only', async () => {
    const { organisation, workspace, ownerActor, hana, mo, sam, year8, science } = await setUp()
    await giveManager(organisation.id, ['member.list', 'activity.read'])
    const hanaActor = await loadActor(testDatabase.db, hana.userId)
    for (const roomId of [year8.id, science.id]) {
      await run((trx) => updateRoom(trx, ownerActor, { roomId, description: 'Changed' }))
    }
    await run((trx) => removeWorkspaceMember(trx, ownerActor, { workspaceId: workspace.id, userId: mo.userId }))
    await run((trx) => removeWorkspaceMember(trx, ownerActor, { workspaceId: workspace.id, userId: sam.userId }))

    const events = await listWorkspaceActivity(testDatabase.db, hanaActor, { workspaceId: workspace.id })
    const subjects = new Set(events.map((event) => event.subject_id))

    expect(subjects.has(year8.id)).toBe(true)
    expect(subjects.has(science.id)).toBe(false)
    expect(subjects.has(sam.userId)).toBe(false)
  })

  it('should bring nobody in by a label, even given labels', async () => {
    const { organisation, workspace, ownerActor, hana, year8 } = await setUp()
    await giveManager(organisation.id, ['label.manage', 'room.add_member'])
    const hanaActor = await loadActor(testDatabase.db, hana.userId)
    const label = await run((trx) =>
      createLabel(trx, ownerActor, {
        organisationId: organisation.id,
        workspaceId: workspace.id,
        appliesTo: LabelAppliesTo.people,
        name: 'Year 8',
        audience: LabelAudience.everyone,
      }),
    )

    await expect(
      run((trx) => addRoomPersonLabel(trx, hanaActor, { roomId: year8.id, labelId: label.id })),
    ).rejects.toBeInstanceOf(ForbiddenError)
  })

  it('should manage the accounts only of the people they can see', async () => {
    const { organisation, workspace, ownerActor, hana, year8 } = await setUp()
    const account = (name: string, username: string) =>
      run((trx) => createManagedAccount(trx, ownerActor, { workspaceId: workspace.id, name, username }))
    const inYear8 = await account('Ali', 'ali')
    const elsewhere = await account('Zara', 'zara')
    await run((trx) => addRoomMembers(trx, ownerActor, { roomId: year8.id, userIds: [inYear8.userId] }))
    await giveManager(organisation.id, ['member.list', 'member.manage_accounts'])
    const hanaActor = await loadActor(testDatabase.db, hana.userId)
    const reset = (userId: string) =>
      run((trx) => resetManagedPassword(trx, hanaActor, { organisationId: organisation.id, userId }))

    await expect(reset(inYear8.userId)).resolves.toBeDefined()
    await expect(reset(elsewhere.userId)).rejects.toBeInstanceOf(ForbiddenError)
  })
})

// Gives the organisation's manager role these actions, as an owner may
const giveManager = async (organisationId: string, actions: string[]) => {
  await testDatabase.db
    .updateTable('app.role')
    .set({ actions })
    .where('organisation_id', '=', organisationId)
    .where('built_in', '=', BuiltInRole.manager)
    .execute()
  await run((trx) => projectWorkspaceRoles(trx, { organisationId }))
}
