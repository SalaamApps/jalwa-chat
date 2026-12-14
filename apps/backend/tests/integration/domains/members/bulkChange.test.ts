import { LabelAppliesTo, LabelAudience, LabelSelection } from '@jalwa/shared/labels'
import { RoomHistory } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import addRoomPersonLabel from '../../../../src/domains/labels/addRoomPersonLabel.ts'
import createLabel from '../../../../src/domains/labels/createLabel.ts'
import createLabelGroup from '../../../../src/domains/labels/createLabelGroup.ts'
import type { BulkChange } from '../../../../src/domains/members/BulkChange.ts'
import startBulkChange from '../../../../src/domains/members/startBulkChange.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import bulkChangeJob from '../../../../src/jobs/kinds/bulkChangeJob.ts'
import createRecordingMailer from '../../../harness/createRecordingMailer.ts'
import createRecordingPushSender from '../../../harness/createRecordingPushSender.ts'
import createTestStorage from '../../../harness/createTestStorage.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
  testDatabase.db.transaction().execute(action)

const runQueuedBulkChanges = async () => {
  const jobs = await testDatabase.db
    .deleteFrom('app.job')
    .where('kind', '=', 'bulk_change')
    .returning('payload')
    .execute()
  for (const job of jobs) {
    await bulkChangeJob.run(
      {
        db: testDatabase.db,
        mailer: createRecordingMailer(),
        storage: createTestStorage(),
        push: createRecordingPushSender().push,
      },
      bulkChangeJob.schema.parse(job.payload),
    )
  }
}

const noChange = {
  addLabelIds: [],
  removeLabelIds: [],
  addRoomIds: [],
  removeRoomIds: [],
  roomHistory: RoomHistory.full,
}

const activeMemberIds = async (roomId: string) =>
  (
    await testDatabase.db
      .selectFrom('sync.room_member')
      .select('user_id')
      .where('room_id', '=', roomId)
      .where('left_at', 'is', null)
      .execute()
  ).map((row) => row.user_id)

describe('bulk changes', () => {
  it('should add people to a room from when they join in one period, and label them into its rooms', async () => {
    const { organisation, workspace, ownerActor, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const trip = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id, name: 'Trip' })
    const choirRoom = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id, name: 'Choir' })
    const choir = await run((trx) =>
      createLabel(trx, ownerActor, {
        organisationId: organisation.id,
        workspaceId: workspace.id,
        name: 'Choir',
        appliesTo: LabelAppliesTo.people,
        audience: LabelAudience.everyone,
      }),
    )
    await run((trx) => addRoomPersonLabel(trx, ownerActor, { roomId: choirRoom.id, labelId: choir.id }))
    const change: BulkChange = {
      ...noChange,
      workspaceId: workspace.id,
      userIds: [jane.userId, sam.userId],
      addLabelIds: [choir.id],
      addRoomIds: [trip.id],
      roomHistory: RoomHistory.fromJoining,
    }

    const people = await run((trx) => startBulkChange(trx, ownerActor, change))
    await runQueuedBulkChanges()

    expect(people).toEqual([
      { userId: jane.userId, joins: 2, leaves: 0 },
      { userId: sam.userId, joins: 2, leaves: 0 },
    ])
    expect((await activeMemberIds(trip.id)).toSorted()).toEqual([ownerActor.userId, jane.userId, sam.userId].toSorted())
    expect((await activeMemberIds(choirRoom.id)).toSorted()).toEqual(
      [ownerActor.userId, jane.userId, sam.userId].toSorted(),
    )
    const periods = await testDatabase.db
      .selectFrom('app.room_period')
      .select('id')
      .where('room_id', '=', trip.id)
      .execute()
    expect(periods).toHaveLength(1)

    await run((trx) =>
      startBulkChange(trx, ownerActor, {
        ...noChange,
        workspaceId: workspace.id,
        userIds: [jane.userId],
        removeRoomIds: [trip.id],
      }),
    )
    await runQueuedBulkChanges()
    expect(await activeMemberIds(trip.id)).not.toContain(jane.userId)
  })

  it('should add more people than one transaction takes to a room in one period, and take them out again', async () => {
    const { organisation, workspace, ownerActor } = await setUpRoomWithMembers(testDatabase.db)
    const trip = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id, name: 'Trip' })
    const userIds: string[] = []
    // More than the job's 500 people a transaction, added 50 at a time
    for (let start = 0; start < 501; start += 50) {
      const added = await Promise.all(
        Array.from({ length: Math.min(50, 501 - start) }, () =>
          addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id }),
        ),
      )
      userIds.push(...added.map(({ userId }) => userId))
    }

    await run((trx) =>
      startBulkChange(trx, ownerActor, {
        ...noChange,
        workspaceId: workspace.id,
        userIds,
        addRoomIds: [trip.id],
        roomHistory: RoomHistory.fromJoining,
      }),
    )
    await runQueuedBulkChanges()

    expect((await activeMemberIds(trip.id)).toSorted()).toEqual([ownerActor.userId, ...userIds].toSorted())
    const periods = await testDatabase.db
      .selectFrom('app.room_period')
      .select('id')
      .where('room_id', '=', trip.id)
      .execute()
    expect(periods).toHaveLength(1)

    await run((trx) =>
      startBulkChange(trx, ownerActor, { ...noChange, workspaceId: workspace.id, userIds, removeRoomIds: [trip.id] }),
    )
    await runQueuedBulkChanges()
    expect(await activeMemberIds(trip.id)).toEqual([ownerActor.userId])
  }, 120_000)

  it('should swap a label in a group that takes one, and refuse someone who may not label people', async () => {
    const { organisation, workspace, ownerActor, jane } = await setUpRoomWithMembers(testDatabase.db)
    const group = await run((trx) =>
      createLabelGroup(trx, ownerActor, {
        organisationId: organisation.id,
        name: 'Role',
        appliesTo: LabelAppliesTo.people,
        selection: LabelSelection.one,
      }),
    )
    const makeRole = (name: string) =>
      run((trx) =>
        createLabel(trx, ownerActor, {
          organisationId: organisation.id,
          groupId: group.id,
          name,
          appliesTo: LabelAppliesTo.people,
          audience: LabelAudience.everyone,
        }),
      )
    const teacher = await makeRole('Teacher')
    const support = await makeRole('Support staff')
    const label = (labelId: string) =>
      run((trx) =>
        startBulkChange(trx, ownerActor, {
          ...noChange,
          workspaceId: workspace.id,
          userIds: [jane.userId],
          addLabelIds: [labelId],
        }),
      )

    await label(teacher.id)
    await runQueuedBulkChanges()
    await label(support.id)
    await runQueuedBulkChanges()

    const labels = await testDatabase.db
      .selectFrom('app.person_label')
      .select('label_id')
      .where('user_id', '=', jane.userId)
      .execute()
    expect(labels.map((row) => row.label_id)).toEqual([support.id])
    await expect(
      run((trx) =>
        startBulkChange(trx, jane, {
          ...noChange,
          workspaceId: workspace.id,
          userIds: [jane.userId],
          addLabelIds: [teacher.id],
        }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenError)
  })
})
