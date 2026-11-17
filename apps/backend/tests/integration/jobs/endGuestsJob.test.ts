import { describe, expect, it } from 'vitest'

import endGuestsJob from '../../../src/jobs/kinds/endGuestsJob.ts'
import loadActor from '../../../src/permissions/loadActor.ts'
import createRecordingMailer from '../../harness/createRecordingMailer.ts'
import createTestStorage from '../../harness/createTestStorage.ts'
import addTestWorkspaceMember from '../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../harness/factories/createTestRoom.ts'
import readRoomState from '../../harness/readRoomState.ts'
import setupTestDatabase from '../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('endGuestsJob', () => {
  it('should take a guest whose time is up out of the workspace and its rooms, and leave others', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const guest = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      expiresAt: new Date(Date.now() + 60_000),
    })
    const stayingGuest = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    })
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [guest.userId, stayingGuest.userId],
    })
    await testDatabase.db
      .updateTable('sync.workspace_member')
      .set({ expires_at: new Date(Date.now() - 1000) })
      .where('user_id', '=', guest.userId)
      .execute()

    await endGuestsJob.run({ db: testDatabase.db, mailer: createRecordingMailer(), storage: createTestStorage() }, {})

    expect((await loadActor(testDatabase.db, guest.userId)).workspaces.has(workspace.id)).toBe(false)
    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.leftMemberIds).toContain(guest.userId)
    expect(state.activeMemberIds).toContain(stayingGuest.userId)
    const audit = await testDatabase.db
      .selectFrom('app.audit_event')
      .select(['action', 'actor_user_id'])
      .where('subject_id', '=', guest.userId)
      .execute()
    expect(audit).toContainEqual({ action: 'member.guest_ended', actor_user_id: null })
  })
})
