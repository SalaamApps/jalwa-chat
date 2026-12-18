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
import createRecordingPushSender from '../../harness/createRecordingPushSender.ts'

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

    await endGuestsJob.run(
      {
        db: testDatabase.db,
        mailer: createRecordingMailer(),
        storage: createTestStorage(),
        push: createRecordingPushSender().push,
      },
      {},
    )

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

  it('should delete the account of a guest left in no organisation, and keep one elsewhere or managed', async () => {
    const { organisation, workspace } = await createTestOrganisation(testDatabase.db)
    const other = await createTestOrganisation(testDatabase.db)
    const onlyHere = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      expiresAt: new Date(Date.now() + 60_000),
    })
    const alsoElsewhere = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      expiresAt: new Date(Date.now() + 60_000),
    })
    await addTestWorkspaceMember(testDatabase.db, {
      organisationId: other.organisation.id,
      workspaceId: other.workspace.id,
      userId: alsoElsewhere.userId,
    })
    const managed = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      expiresAt: new Date(Date.now() + 60_000),
    })
    await testDatabase.db
      .updateTable('sync.organisation_member')
      .set({ managed: true, username: 'visiting.pupil' })
      .where('user_id', '=', managed.userId)
      .execute()
    await testDatabase.db
      .updateTable('sync.workspace_member')
      .set({ expires_at: new Date(Date.now() - 1000) })
      .where('workspace_id', '=', workspace.id)
      .where('expires_at', 'is not', null)
      .execute()

    await endGuestsJob.run(
      {
        db: testDatabase.db,
        mailer: createRecordingMailer(),
        storage: createTestStorage(),
        push: createRecordingPushSender().push,
      },
      {},
    )

    const users = await testDatabase.db
      .selectFrom('app.user')
      .select(['id', 'deleted_at', 'email'])
      .where('id', 'in', [onlyHere.userId, alsoElsewhere.userId, managed.userId])
      .execute()
    const deleted = users.find((user) => user.id === onlyHere.userId)
    expect(deleted?.deleted_at).not.toBeNull()
    expect(deleted?.email).toBeNull()
    expect(users.find((user) => user.id === alsoElsewhere.userId)?.deleted_at).toBeNull()
    expect(users.find((user) => user.id === managed.userId)?.deleted_at).toBeNull()
    expect((await loadActor(testDatabase.db, alsoElsewhere.userId)).workspaces.has(other.workspace.id)).toBe(true)
    const audit = await testDatabase.db
      .selectFrom('app.audit_event')
      .select(['action', 'subject_id'])
      .where('action', '=', 'account.guest_deleted')
      .where('organisation_id', '=', organisation.id)
      .execute()
    expect(audit).toEqual([{ action: 'account.guest_deleted', subject_id: onlyHere.userId }])
  })

  it('should clear a backlog bigger than one batch over the runs after it', async () => {
    const { organisation, workspace } = await createTestOrganisation(testDatabase.db)
    const guests: { userId: string }[] = []
    for (let index = 0; index < 120; index++) {
      guests.push(
        await addTestWorkspaceMember(testDatabase.db, {
          organisationId: organisation.id,
          workspaceId: workspace.id,
          expiresAt: new Date(Date.now() + 60_000),
        }),
      )
    }
    await testDatabase.db
      .updateTable('sync.workspace_member')
      .set({ expires_at: new Date(Date.now() - 1000) })
      .where('workspace_id', '=', workspace.id)
      .where('expires_at', 'is not', null)
      .execute()

    const runOnce = () =>
      endGuestsJob.run(
        {
          db: testDatabase.db,
          mailer: createRecordingMailer(),
          storage: createTestStorage(),
          push: createRecordingPushSender().push,
        },
        {},
      )
    const countLeft = async () =>
      (
        await testDatabase.db
          .selectFrom('sync.workspace_member')
          .select('id')
          .where('workspace_id', '=', workspace.id)
          .where(
            'user_id',
            'in',
            guests.map((guest) => guest.userId),
          )
          .execute()
      ).length

    await runOnce()
    expect(await countLeft()).toBe(20)
    await runOnce()

    const left = await testDatabase.db
      .selectFrom('sync.workspace_member')
      .select('id')
      .where('workspace_id', '=', workspace.id)
      .where(
        'user_id',
        'in',
        guests.map((guest) => guest.userId),
      )
      .execute()
    expect(left).toEqual([])
  })
})
