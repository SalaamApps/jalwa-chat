import { LabelAppliesTo, LabelAudience } from '@jalwa/shared/labels'
import { RoomHistory } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import addRoomPersonLabel from '../../../../src/domains/labels/addRoomPersonLabel.ts'
import createLabel from '../../../../src/domains/labels/createLabel.ts'
import setPersonLabels from '../../../../src/domains/labels/setPersonLabels.ts'
import addRoomMembers from '../../../../src/domains/rooms/addRoomMembers.ts'
import removeRoomMember from '../../../../src/domains/rooms/removeRoomMember.ts'
import setRoomAdmin from '../../../../src/domains/rooms/setRoomAdmin.ts'
import openSupportConversation from '../../../../src/domains/support/openSupportConversation.ts'
import createTodo from '../../../../src/domains/todos/createTodo.ts'
import setAdminsHoldAll from '../../../../src/domains/workspaces/setAdminsHoldAll.ts'
import repairJob from '../../../../src/jobs/kinds/repairJob.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import createRecordingMailer from '../../../harness/createRecordingMailer.ts'
import createRecordingPushSender from '../../../harness/createRecordingPushSender.ts'
import createTestStorage from '../../../harness/createTestStorage.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'

import repairOrganisation from '../../../../src/domains/repair/repairOrganisation.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('repairOrganisation', () => {
  it('should change nothing after ordinary actions, and put back projected rows that drifted', async () => {
    const { organisation, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    await postTestMessage(testDatabase.db, jane, { roomId: room.id })

    expect(await repairOrganisation(testDatabase.db, organisation.id)).toBe(0)

    await testDatabase.db.deleteFrom('sync.user_room').where('user_id', '=', jane.userId).execute()
    await testDatabase.db
      .updateTable('sync.room_member')
      .set({ name: 'Wrong' })
      .where('user_id', '=', jane.userId)
      .execute()

    expect(await repairOrganisation(testDatabase.db, organisation.id)).toBe(2)
    expect(await repairOrganisation(testDatabase.db, organisation.id)).toBe(0)
  })

  it('should find nothing to change after many kinds of action', async () => {
    const { organisation, workspace, ownerActor, room, jane, sam, olly } = await setUpRoomWithMembers(testDatabase.db)
    const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
      testDatabase.db.transaction().execute(action)
    const choir = await run((trx) =>
      createLabel(trx, ownerActor, {
        organisationId: organisation.id,
        workspaceId: workspace.id,
        name: 'Choir',
        appliesTo: LabelAppliesTo.people,
        audience: LabelAudience.everyone,
        shownBesideName: true,
      }),
    )
    const choirRoom = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id, name: 'Choir' })
    await run((trx) => addRoomPersonLabel(trx, ownerActor, { roomId: choirRoom.id, labelId: choir.id }))
    await run((trx) =>
      setPersonLabels(trx, ownerActor, { workspaceId: workspace.id, userId: jane.userId, labelIds: [choir.id] }),
    )
    await run((trx) => setRoomAdmin(trx, ownerActor, { roomId: room.id, userId: sam.userId, admin: true }))
    await run((trx) =>
      addRoomMembers(trx, ownerActor, { roomId: room.id, userIds: [olly.userId], history: RoomHistory.fromJoining }),
    )
    const task = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id, content: 'Forms' })
    await run((trx) => createTodo(trx, ownerActor, { id: crypto.randomUUID(), messageId: task.id }))
    await run((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: jane.userId }))
    await run((trx) => setAdminsHoldAll(trx, ownerActor, { workspaceId: workspace.id, holdAll: false }))
    await postTestMessage(testDatabase.db, sam, { roomId: room.id, content: 'After' })
    const support = await run((trx) => openSupportConversation(trx, sam, { workspaceId: workspace.id }))
    await postTestMessage(testDatabase.db, await loadActor(testDatabase.db, sam.userId), {
      roomId: support.id,
      content: 'Help',
    })

    expect(await repairOrganisation(testDatabase.db, organisation.id)).toBe(0)
  })

  it('should alert by email when the daily repair finds drift', async () => {
    const { jane } = await setUpRoomWithMembers(testDatabase.db)
    await testDatabase.db.deleteFrom('sync.user_room').where('user_id', '=', jane.userId).execute()

    await repairJob.run(
      {
        db: testDatabase.db,
        mailer: createRecordingMailer(),
        storage: createTestStorage(),
        push: createRecordingPushSender().push,
        alertEmail: 'ops@example.com',
      },
      {},
    )

    const alerts = await testDatabase.db
      .selectFrom('app.job')
      .select('payload')
      .where('kind', '=', 'send_email')
      .execute()
    expect(alerts.map((job) => job.payload)).toContainEqual(
      expect.objectContaining({
        to: 'ops@example.com',
        subject: 'Jalwa alert: The daily repair changed projected rows',
      }),
    )
  })
})
