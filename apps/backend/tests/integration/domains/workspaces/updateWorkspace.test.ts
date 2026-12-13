import { WorkspaceRole } from '@jalwa/shared/roles'
import { describe, expect, it } from 'vitest'

import inviteMember from '../../../../src/domains/members/inviteMember.ts'
import updateWorkspace from '../../../../src/domains/workspaces/updateWorkspace.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestUser from '../../../harness/factories/createTestUser.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('updateWorkspace', () => {
  it('should let an owner rename a workspace, renaming its pending invites too', async () => {
    const { workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const invitee = await createTestUser(testDatabase.db)
    await testDatabase.db.transaction().execute((trx) =>
      inviteMember(trx, ownerActor, {
        workspaceId: workspace.id,
        email: invitee.email ?? '',
        role: WorkspaceRole.member,
      }),
    )

    const renamed = await testDatabase.db
      .transaction()
      .execute((trx) => updateWorkspace(trx, ownerActor, { workspaceId: workspace.id, name: 'South' }))

    expect(renamed.name).toBe('South')
    const invite = await testDatabase.db
      .selectFrom('sync.pending_invite')
      .select('workspace_name')
      .where('user_id', '=', invitee.id)
      .executeTakeFirstOrThrow()
    expect(invite.workspace_name).toBe('South')
  })

  it('should change only the time zone when only it is given, keeping the name', async () => {
    const { workspace, ownerActor } = await createTestOrganisation(testDatabase.db)

    const updated = await testDatabase.db
      .transaction()
      .execute((trx) => updateWorkspace(trx, ownerActor, { workspaceId: workspace.id, timeZone: 'Asia/Karachi' }))

    expect(updated).toMatchObject({ name: workspace.name, time_zone: 'Asia/Karachi' })
    const events = await testDatabase.db
      .selectFrom('app.audit_event')
      .select('details')
      .where('action', '=', 'workspace.update')
      .where('workspace_id', '=', workspace.id)
      .execute()
    expect(events.map((event) => event.details)).toEqual([{ time_zone: 'Asia/Karachi' }])
  })

  it('should write nothing when nothing changes', async () => {
    const { workspace, ownerActor } = await createTestOrganisation(testDatabase.db)

    await testDatabase.db.transaction().execute((trx) =>
      updateWorkspace(trx, ownerActor, {
        workspaceId: workspace.id,
        name: workspace.name,
        timeZone: workspace.time_zone,
      }),
    )

    const events = await testDatabase.db
      .selectFrom('app.audit_event')
      .select('id')
      .where('action', '=', 'workspace.update')
      .where('workspace_id', '=', workspace.id)
      .execute()
    expect(events).toEqual([])
  })

  it('should refuse a workspace admin who is not an owner', async () => {
    const { organisation, workspace } = await createTestOrganisation(testDatabase.db)
    const admin = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })
    const adminActor = await loadActor(testDatabase.db, admin.userId)

    await expect(
      testDatabase.db
        .transaction()
        .execute((trx) => updateWorkspace(trx, adminActor, { workspaceId: workspace.id, name: 'South' })),
    ).rejects.toThrow(ForbiddenError)
  })
})
