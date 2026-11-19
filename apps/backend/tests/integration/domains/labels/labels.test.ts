import { LabelAppliesTo, LabelAudience, LabelSelection } from '@jalwa/shared/labels'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { WorkspaceRole } from '@jalwa/shared/roles'
import { RoomHistory } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import addRoomPersonLabel from '../../../../src/domains/labels/addRoomPersonLabel.ts'
import createLabel, { type CreateLabel } from '../../../../src/domains/labels/createLabel.ts'
import createLabelGroup from '../../../../src/domains/labels/createLabelGroup.ts'
import deleteLabel from '../../../../src/domains/labels/deleteLabel.ts'
import deleteLabelGroup from '../../../../src/domains/labels/deleteLabelGroup.ts'
import refreshLabelCopies from '../../../../src/domains/labels/refreshLabelCopies.ts'
import removeRoomPersonLabel from '../../../../src/domains/labels/removeRoomPersonLabel.ts'
import setDefaultGrouping from '../../../../src/domains/labels/setDefaultGrouping.ts'
import setPersonLabels from '../../../../src/domains/labels/setPersonLabels.ts'
import setRoomLabels from '../../../../src/domains/labels/setRoomLabels.ts'
import updateLabel from '../../../../src/domains/labels/updateLabel.ts'
import updateLabelGroup from '../../../../src/domains/labels/updateLabelGroup.ts'
import inviteMember from '../../../../src/domains/members/inviteMember.ts'
import joinWorkspace from '../../../../src/domains/members/joinWorkspace.ts'
import revokeInvite from '../../../../src/domains/members/revokeInvite.ts'
import removeRoomMember from '../../../../src/domains/rooms/removeRoomMember.ts'
import setRoomAdmin from '../../../../src/domains/rooms/setRoomAdmin.ts'
import createWorkspace from '../../../../src/domains/workspaces/createWorkspace.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import LabelGroupInUseError from '../../../../src/errors/LabelGroupInUseError.ts'
import LabelInUseError from '../../../../src/errors/LabelInUseError.ts'
import NotFoundError from '../../../../src/errors/NotFoundError.ts'
import RoomMembershipLockedError from '../../../../src/errors/RoomMembershipLockedError.ts'
import ValidationError from '../../../../src/errors/ValidationError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import createTestUser from '../../../harness/factories/createTestUser.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
  testDatabase.db.transaction().execute(action)

/**
 * An organisation whose owner runs the workspace, with Ada, a workspace admin who is not an owner, Jane and Sam,
 * members of the room, and Olly, in the workspace but not the room.
 */
const setUp = async () => {
  const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
  const add = (role = WorkspaceRole.member) =>
    addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id, role })
  const [adaMember, janeMember, samMember, ollyMember] = await Promise.all([
    add(WorkspaceRole.admin),
    add(),
    add(),
    add(),
  ])
  const room = await createTestRoom(testDatabase.db, ownerActor, {
    workspaceId: workspace.id,
    memberUserIds: [janeMember.userId, samMember.userId],
  })
  const [ada, jane, sam, olly] = await Promise.all(
    [adaMember, janeMember, samMember, ollyMember].map((member) => loadActor(testDatabase.db, member.userId)),
  )
  if (!ada || !jane || !sam || !olly) throw new Error('Missing actor')

  const makeLabel = (actor: Actor, input: Partial<CreateLabel> & { name: string; appliesTo: LabelAppliesTo }) =>
    run((trx) =>
      createLabel(trx, actor, {
        organisationId: organisation.id,
        workspaceId: workspace.id,
        audience: LabelAudience.everyone,
        ...input,
      }),
    )

  return { organisation, workspace, ownerActor, room, ada, jane, sam, olly, makeLabel }
}

const readMember = (roomId: string, userId: string) =>
  testDatabase.db
    .selectFrom('sync.room_member')
    .select(['label_ids', 'left_at'])
    .where('room_id', '=', roomId)
    .where('user_id', '=', userId)
    .executeTakeFirst()

const readUserRoomLabelIds = async (roomId: string, userId: string) => {
  const row = await testDatabase.db
    .selectFrom('sync.user_room')
    .select('label_ids')
    .where('room_id', '=', roomId)
    .where('user_id', '=', userId)
    .executeTakeFirstOrThrow()
  return row.label_ids
}

describe('making labels', () => {
  it('should let workspace admins make their workspace labels, and only owners make the organisation ones', async () => {
    const { ada, jane, ownerActor, makeLabel } = await setUp()

    await expect(makeLabel(ada, { name: 'Chess club', appliesTo: LabelAppliesTo.people })).resolves.toBeTruthy()
    await expect(makeLabel(jane, { name: 'Football', appliesTo: LabelAppliesTo.people })).rejects.toThrow(
      ForbiddenError,
    )
    await expect(
      makeLabel(ada, { name: 'Teacher', appliesTo: LabelAppliesTo.people, workspaceId: null }),
    ).rejects.toThrow(ForbiddenError)
    await expect(
      makeLabel(ownerActor, { name: 'Teacher', appliesTo: LabelAppliesTo.people, workspaceId: null }),
    ).resolves.toBeTruthy()
  })

  it('should refuse a label for people in a group for rooms', async () => {
    const { organisation, workspace, ada, makeLabel } = await setUp()
    const group = await run((trx) =>
      createLabelGroup(trx, ada, {
        organisationId: organisation.id,
        workspaceId: workspace.id,
        appliesTo: LabelAppliesTo.rooms,
        name: 'Branch',
        selection: LabelSelection.one,
      }),
    )

    await expect(
      makeLabel(ada, { name: 'North', appliesTo: LabelAppliesTo.people, groupId: group.id }),
    ).rejects.toThrow(ValidationError)
  })
})

describe('moving labels', () => {
  it('should move a label into a group and out, bringing the order of its copies in step', async () => {
    const { organisation, workspace, room, ada, jane, makeLabel } = await setUp()
    const teacher = await makeLabel(ada, { name: 'Teacher', appliesTo: LabelAppliesTo.people, shownBesideName: true })
    const prefect = await makeLabel(ada, { name: 'Prefect', appliesTo: LabelAppliesTo.people, shownBesideName: true })
    const role = await run((trx) =>
      createLabelGroup(trx, ada, {
        organisationId: organisation.id,
        workspaceId: workspace.id,
        appliesTo: LabelAppliesTo.people,
        name: 'Role',
        selection: LabelSelection.many,
      }),
    )
    await run((trx) =>
      setPersonLabels(trx, ada, { workspaceId: workspace.id, userId: jane.userId, labelIds: [teacher.id, prefect.id] }),
    )
    expect((await readMember(room.id, jane.userId))?.label_ids).toEqual([teacher.id, prefect.id])

    const moved = await run((trx) => updateLabel(trx, ada, { labelId: prefect.id, groupId: role.id }))
    await refreshLabelCopies(testDatabase.db, prefect.id)

    expect(moved.group_id).toBe(role.id)
    expect((await readMember(room.id, jane.userId))?.label_ids).toEqual([prefect.id, teacher.id])

    const movedOut = await run((trx) => updateLabel(trx, ada, { labelId: prefect.id, groupId: null }))
    expect(movedOut.group_id).toBeNull()
  })

  it('should refuse a group for the other kind, of another scope, or archived', async () => {
    const { organisation, workspace, ownerActor, ada, makeLabel } = await setUp()
    const teacher = await makeLabel(ada, { name: 'Teacher', appliesTo: LabelAppliesTo.people })
    const makeGroup = (input: { appliesTo: LabelAppliesTo; workspaceId: string | null }) =>
      run((trx) =>
        createLabelGroup(trx, ownerActor, {
          organisationId: organisation.id,
          name: 'Group',
          selection: LabelSelection.many,
          ...input,
        }),
      )
    const forRooms = await makeGroup({ appliesTo: LabelAppliesTo.rooms, workspaceId: workspace.id })
    const organisationWide = await makeGroup({ appliesTo: LabelAppliesTo.people, workspaceId: null })
    const archived = await makeGroup({ appliesTo: LabelAppliesTo.people, workspaceId: workspace.id })
    await run((trx) => updateLabelGroup(trx, ownerActor, { groupId: archived.id, archived: true }))

    await expect(run((trx) => updateLabel(trx, ada, { labelId: teacher.id, groupId: forRooms.id }))).rejects.toThrow(
      ValidationError,
    )
    await expect(
      run((trx) => updateLabel(trx, ada, { labelId: teacher.id, groupId: organisationWide.id })),
    ).rejects.toThrow(ValidationError)
    await expect(run((trx) => updateLabel(trx, ada, { labelId: teacher.id, groupId: archived.id }))).rejects.toThrow(
      NotFoundError,
    )
  })
})

describe('deleting labels and groups', () => {
  it('should delete a label nothing uses', async () => {
    const { ada, makeLabel } = await setUp()
    const typo = await makeLabel(ada, { name: 'Teahcer', appliesTo: LabelAppliesTo.people, shownBesideName: true })

    await run((trx) => deleteLabel(trx, ada, { labelId: typo.id }))

    const row = await testDatabase.db.selectFrom('sync.label').select('id').where('id', '=', typo.id).executeTakeFirst()
    expect(row).toBeUndefined()
  })

  it('should refuse a label on a person, on a room, or filling a room', async () => {
    const { workspace, room, ada, jane, makeLabel } = await setUp()
    const onPerson = await makeLabel(ada, { name: 'Teacher', appliesTo: LabelAppliesTo.people })
    const onRoom = await makeLabel(ada, { name: 'North', appliesTo: LabelAppliesTo.rooms })
    const filling = await makeLabel(ada, { name: 'Choir', appliesTo: LabelAppliesTo.people })
    await run((trx) =>
      setPersonLabels(trx, ada, { workspaceId: workspace.id, userId: jane.userId, labelIds: [onPerson.id] }),
    )
    await run((trx) => setRoomLabels(trx, ada, { roomId: room.id, labelIds: [onRoom.id] }))
    await run((trx) => addRoomPersonLabel(trx, ada, { roomId: room.id, labelId: filling.id }))

    for (const label of [onPerson, onRoom, filling]) {
      await expect(run((trx) => deleteLabel(trx, ada, { labelId: label.id }))).rejects.toThrow(LabelInUseError)
    }
  })

  it('should refuse a label a pending invite gives, and delete it once the invite is withdrawn', async () => {
    const { workspace, ada, makeLabel } = await setUp()
    const label = await makeLabel(ada, { name: 'Year 7', appliesTo: LabelAppliesTo.people })
    const invite = await run((trx) =>
      inviteMember(trx, ada, {
        workspaceId: workspace.id,
        email: 'newcomer@example.com',
        role: WorkspaceRole.member,
        labelIds: [label.id],
      }),
    )

    await expect(run((trx) => deleteLabel(trx, ada, { labelId: label.id }))).rejects.toThrow(LabelInUseError)
    await run((trx) => revokeInvite(trx, ada, { inviteId: invite.id }))
    await run((trx) => deleteLabel(trx, ada, { labelId: label.id }))
  })

  it('should delete only an empty group that no room list is grouped by', async () => {
    const { organisation, workspace, ada, makeLabel } = await setUp()
    const makeGroup = (name: string) =>
      run((trx) =>
        createLabelGroup(trx, ada, {
          organisationId: organisation.id,
          workspaceId: workspace.id,
          appliesTo: LabelAppliesTo.rooms,
          name,
          selection: LabelSelection.many,
        }),
      )
    const holding = await makeGroup('Branch')
    const grouping = await makeGroup('Phase')
    const empty = await makeGroup('Spare')
    const archived = await makeLabel(ada, { name: 'North', appliesTo: LabelAppliesTo.rooms, groupId: holding.id })
    await run((trx) => updateLabel(trx, ada, { labelId: archived.id, archived: true }))
    await run((trx) => setDefaultGrouping(trx, ada, { workspaceId: workspace.id, groupIds: [grouping.id] }))

    await expect(run((trx) => deleteLabelGroup(trx, ada, { groupId: holding.id }))).rejects.toThrow(
      LabelGroupInUseError,
    )
    await expect(run((trx) => deleteLabelGroup(trx, ada, { groupId: grouping.id }))).rejects.toThrow(
      LabelGroupInUseError,
    )
    await run((trx) => deleteLabelGroup(trx, ada, { groupId: empty.id }))
  })

  it('should refuse someone who cannot manage the labels', async () => {
    const { ada, jane, makeLabel } = await setUp()
    const label = await makeLabel(ada, { name: 'Teacher', appliesTo: LabelAppliesTo.people })

    await expect(run((trx) => deleteLabel(trx, jane, { labelId: label.id }))).rejects.toThrow(ForbiddenError)
  })
})

describe('labels on rooms', () => {
  it('should show a room label to everyone in the room, and one for admins only to admins only', async () => {
    const { ownerActor, room, ada, jane, makeLabel } = await setUp()
    const north = await makeLabel(ada, { name: 'North', appliesTo: LabelAppliesTo.rooms })
    const review = await makeLabel(ada, {
      name: 'Under review',
      appliesTo: LabelAppliesTo.rooms,
      audience: LabelAudience.admins,
    })

    await run((trx) => setRoomLabels(trx, ada, { roomId: room.id, labelIds: [north.id, review.id] }))

    expect(await readUserRoomLabelIds(room.id, jane.userId)).toEqual([north.id])
    expect((await readUserRoomLabelIds(room.id, ownerActor.userId)).toSorted()).toEqual(
      [north.id, review.id].toSorted(),
    )
  })

  it('should let a room admin set labels for everyone, keeping those for admins only it cannot see', async () => {
    const { ownerActor, room, ada, jane, makeLabel } = await setUp()
    const north = await makeLabel(ada, { name: 'North', appliesTo: LabelAppliesTo.rooms })
    const south = await makeLabel(ada, { name: 'South', appliesTo: LabelAppliesTo.rooms })
    const review = await makeLabel(ada, {
      name: 'Under review',
      appliesTo: LabelAppliesTo.rooms,
      audience: LabelAudience.admins,
    })
    await run((trx) => setRoomLabels(trx, ada, { roomId: room.id, labelIds: [north.id, review.id] }))
    await run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: jane.userId, admin: true }))
    const roomAdmin = await loadActor(testDatabase.db, jane.userId)

    await expect(
      run((trx) => setRoomLabels(trx, roomAdmin, { roomId: room.id, labelIds: [review.id] })),
    ).rejects.toThrow(ForbiddenError)
    await run((trx) => setRoomLabels(trx, roomAdmin, { roomId: room.id, labelIds: [south.id] }))

    expect((await readUserRoomLabelIds(room.id, ownerActor.userId)).toSorted()).toEqual(
      [south.id, review.id].toSorted(),
    )
  })

  it('should refuse two labels from a group that takes one', async () => {
    const { organisation, workspace, room, ada, makeLabel } = await setUp()
    const group = await run((trx) =>
      createLabelGroup(trx, ada, {
        organisationId: organisation.id,
        workspaceId: workspace.id,
        appliesTo: LabelAppliesTo.rooms,
        name: 'Branch',
        selection: LabelSelection.one,
      }),
    )
    const north = await makeLabel(ada, { name: 'North', appliesTo: LabelAppliesTo.rooms, groupId: group.id })
    const south = await makeLabel(ada, { name: 'South', appliesTo: LabelAppliesTo.rooms, groupId: group.id })

    await expect(
      run((trx) => setRoomLabels(trx, ada, { roomId: room.id, labelIds: [north.id, south.id] })),
    ).rejects.toThrow(ValidationError)
  })
})

describe('labels on people', () => {
  it('should show a label beside a name when it is set to, and send one for admins only to admins only', async () => {
    const { workspace, room, ada, jane, makeLabel } = await setUp()
    const teacher = await makeLabel(ada, { name: 'Teacher', appliesTo: LabelAppliesTo.people, shownBesideName: true })
    const quiet = await makeLabel(ada, { name: 'Quiet', appliesTo: LabelAppliesTo.people })
    const meals = await makeLabel(ada, {
      name: 'Free school meals',
      appliesTo: LabelAppliesTo.people,
      audience: LabelAudience.admins,
      shownBesideName: true,
    })

    await run((trx) =>
      setPersonLabels(trx, ada, {
        workspaceId: workspace.id,
        userId: jane.userId,
        labelIds: [teacher.id, quiet.id, meals.id],
      }),
    )

    expect((await readMember(room.id, jane.userId))?.label_ids).toEqual([teacher.id])
    const adminRows = await testDatabase.db
      .selectFrom('sync.admin_person_label')
      .select(['workspace_id', 'label_id'])
      .where('user_id', '=', jane.userId)
      .execute()
    expect(adminRows).toEqual([{ workspace_id: workspace.id, label_id: meals.id }])
  })

  it('should bring copies in step when a label stops showing beside names', async () => {
    const { workspace, room, ada, jane, makeLabel } = await setUp()
    const teacher = await makeLabel(ada, { name: 'Teacher', appliesTo: LabelAppliesTo.people, shownBesideName: true })
    await run((trx) =>
      setPersonLabels(trx, ada, { workspaceId: workspace.id, userId: jane.userId, labelIds: [teacher.id] }),
    )

    await run((trx) => updateLabel(trx, ada, { labelId: teacher.id, shownBesideName: false }))
    await refreshLabelCopies(testDatabase.db, teacher.id)

    expect((await readMember(room.id, jane.userId))?.label_ids).toEqual([])
  })
})

describe('labels that fill rooms', () => {
  it('should bring in everyone with the label, and whoever gets it later', async () => {
    const { workspace, room, ada, olly, makeLabel } = await setUp()
    const choir = await makeLabel(ada, { name: 'Choir', appliesTo: LabelAppliesTo.people })
    const [first, later] = await Promise.all([
      addTestWorkspaceMember(testDatabase.db, { organisationId: workspace.organisation_id, workspaceId: workspace.id }),
      addTestWorkspaceMember(testDatabase.db, { organisationId: workspace.organisation_id, workspaceId: workspace.id }),
    ])
    await run((trx) =>
      setPersonLabels(trx, ada, { workspaceId: workspace.id, userId: first.userId, labelIds: [choir.id] }),
    )

    await run((trx) => addRoomPersonLabel(trx, ada, { roomId: room.id, labelId: choir.id }))
    await run((trx) =>
      setPersonLabels(trx, ada, { workspaceId: workspace.id, userId: later.userId, labelIds: [choir.id] }),
    )

    expect((await readMember(room.id, first.userId))?.left_at).toBeNull()
    expect((await readMember(room.id, later.userId))?.left_at).toBeNull()
    expect(await readMember(room.id, olly.userId)).toBeUndefined()
  })

  it('should keep someone who came with a label from being removed alone, and take them out with it', async () => {
    const { workspace, ownerActor, room, ada, olly, makeLabel } = await setUp()
    const choir = await makeLabel(ada, { name: 'Choir', appliesTo: LabelAppliesTo.people })
    await run((trx) =>
      setPersonLabels(trx, ada, { workspaceId: workspace.id, userId: olly.userId, labelIds: [choir.id] }),
    )
    await run((trx) => addRoomPersonLabel(trx, ada, { roomId: room.id, labelId: choir.id }))

    await expect(
      run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: olly.userId })),
    ).rejects.toThrow(RoomMembershipLockedError)

    await run((trx) => removeRoomPersonLabel(trx, ada, { roomId: room.id, labelId: choir.id }))
    expect((await readMember(room.id, olly.userId))?.left_at).not.toBeNull()
  })

  it('should keep an archived label, and the rooms it fills, when the person labels are changed', async () => {
    const { workspace, room, ada, olly, makeLabel } = await setUp()
    const choir = await makeLabel(ada, { name: 'Choir', appliesTo: LabelAppliesTo.people })
    const teacher = await makeLabel(ada, { name: 'Teacher', appliesTo: LabelAppliesTo.people })
    await run((trx) =>
      setPersonLabels(trx, ada, { workspaceId: workspace.id, userId: olly.userId, labelIds: [choir.id] }),
    )
    await run((trx) => addRoomPersonLabel(trx, ada, { roomId: room.id, labelId: choir.id }))
    await run((trx) => updateLabel(trx, ada, { labelId: choir.id, archived: true }))

    await run((trx) =>
      setPersonLabels(trx, ada, { workspaceId: workspace.id, userId: olly.userId, labelIds: [teacher.id] }),
    )

    expect((await readMember(room.id, olly.userId))?.left_at).toBeNull()
  })

  it('should take someone out when their label is taken away, unless they are in the room another way', async () => {
    const { workspace, room, ada, jane, olly, makeLabel } = await setUp()
    const choir = await makeLabel(ada, { name: 'Choir', appliesTo: LabelAppliesTo.people })
    for (const userId of [jane.userId, olly.userId]) {
      await run((trx) => setPersonLabels(trx, ada, { workspaceId: workspace.id, userId, labelIds: [choir.id] }))
    }
    await run((trx) => addRoomPersonLabel(trx, ada, { roomId: room.id, labelId: choir.id }))

    for (const userId of [jane.userId, olly.userId]) {
      await run((trx) => setPersonLabels(trx, ada, { workspaceId: workspace.id, userId, labelIds: [] }))
    }

    expect((await readMember(room.id, jane.userId))?.left_at).toBeNull()
    expect((await readMember(room.id, olly.userId))?.left_at).not.toBeNull()
  })

  it('should give someone who gets the label later the room from then, when the room chose that', async () => {
    const { workspace, room, ada, olly, makeLabel } = await setUp()
    const choir = await makeLabel(ada, { name: 'Choir', appliesTo: LabelAppliesTo.people })
    await run((trx) =>
      addRoomPersonLabel(trx, ada, { roomId: room.id, labelId: choir.id, history: RoomHistory.fromJoining }),
    )

    await run((trx) =>
      setPersonLabels(trx, ada, { workspaceId: workspace.id, userId: olly.userId, labelIds: [choir.id] }),
    )

    const [reader, periods] = await Promise.all([
      testDatabase.db
        .selectFrom('sync.room_reader')
        .select('id')
        .where('room_id', '=', room.id)
        .where('user_id', '=', olly.userId)
        .executeTakeFirst(),
      testDatabase.db
        .selectFrom('sync.member_period')
        .select('id')
        .where('room_id', '=', room.id)
        .where('user_id', '=', olly.userId)
        .execute(),
    ])
    expect(reader).toBeUndefined()
    expect(periods).toHaveLength(1)
  })

  it('should fill a room only with people in its workspace, and add someone who joins that workspace later', async () => {
    const { organisation, workspace, ownerActor, room, makeLabel } = await setUp()
    const teacher = await makeLabel(ownerActor, {
      name: 'Teacher',
      appliesTo: LabelAppliesTo.people,
      workspaceId: null,
    })
    const south = await run((trx) =>
      createWorkspace(trx, ownerActor, { organisationId: organisation.id, name: 'South', timeZone: 'Europe/London' }),
    )
    const ownerInSouth = await loadActor(testDatabase.db, ownerActor.userId)
    const southTeacher = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: south.id,
    })
    await run((trx) =>
      setPersonLabels(trx, ownerInSouth, {
        workspaceId: south.id,
        userId: southTeacher.userId,
        labelIds: [teacher.id],
      }),
    )

    await run((trx) => addRoomPersonLabel(trx, ownerActor, { roomId: room.id, labelId: teacher.id }))
    expect(await readMember(room.id, southTeacher.userId)).toBeUndefined()

    await run((trx) =>
      joinWorkspace(trx, {
        organisationId: organisation.id,
        workspaceId: workspace.id,
        userId: southTeacher.userId,
        role: WorkspaceRole.member,
        expiresAt: null,
        roomIds: [],
        addedByUserId: ownerActor.userId,
      }),
    )
    expect((await readMember(room.id, southTeacher.userId))?.left_at).toBeNull()
  })
})

describe('setDefaultGrouping', () => {
  it('should copy the grouping to everyone in the workspace and to people who join later', async () => {
    const { organisation, workspace, ada, jane } = await setUp()
    const group = await run((trx) =>
      createLabelGroup(trx, ada, {
        organisationId: organisation.id,
        workspaceId: workspace.id,
        appliesTo: LabelAppliesTo.rooms,
        name: 'Branch',
        selection: LabelSelection.one,
      }),
    )

    await run((trx) => setDefaultGrouping(trx, ada, { workspaceId: workspace.id, groupIds: [group.id] }))
    const newcomer = await createTestUser(testDatabase.db)
    await run((trx) =>
      joinWorkspace(trx, {
        organisationId: organisation.id,
        workspaceId: workspace.id,
        userId: newcomer.id,
        role: WorkspaceRole.member,
        expiresAt: null,
        roomIds: [],
        addedByUserId: ada.userId,
      }),
    )

    const rows = await testDatabase.db
      .selectFrom('sync.workspace_member')
      .select(['user_id', 'default_grouping'])
      .where('workspace_id', '=', workspace.id)
      .where('user_id', 'in', [jane.userId, newcomer.id])
      .execute()
    expect(rows.map((row) => row.default_grouping)).toEqual([[group.id], [group.id]])
  })

  it('should refuse a group for people', async () => {
    const { organisation, workspace, ada } = await setUp()
    const group = await run((trx) =>
      createLabelGroup(trx, ada, {
        organisationId: organisation.id,
        workspaceId: workspace.id,
        appliesTo: LabelAppliesTo.people,
        name: 'Role',
        selection: LabelSelection.many,
      }),
    )

    await expect(
      run((trx) => setDefaultGrouping(trx, ada, { workspaceId: workspace.id, groupIds: [group.id] })),
    ).rejects.toThrow(ValidationError)
  })
})
