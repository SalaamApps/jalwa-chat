import { WorkspaceRole } from '@jalwa/shared/roles'
import { describe, expect, it } from 'vitest'

import addOwner from '../../../../src/domains/organisations/addOwner.ts'
import createWorkspace from '../../../../src/domains/workspaces/createWorkspace.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('createWorkspace', () => {
  it('should let an owner add a workspace', async () => {
    const { organisation, ownerActor } = await createTestOrganisation(testDatabase.db)

    const workspace = await testDatabase.db
      .transaction()
      .execute((trx) =>
        createWorkspace(trx, ownerActor, { organisationId: organisation.id, name: 'South', timeZone: 'Europe/London' }),
      )

    expect(workspace).toMatchObject({
      organisation_id: organisation.id,
      name: 'South',
      quiet_hours_start: '22:00',
      quiet_hours_end: '07:00',
    })
  })

  it('should make every owner an admin of the new workspace', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const second = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    await testDatabase.db
      .transaction()
      .execute((trx) => addOwner(trx, ownerActor, { organisationId: organisation.id, userId: second.userId }))
    const refreshedOwner = await loadActor(testDatabase.db, ownerActor.userId)

    const newWorkspace = await testDatabase.db
      .transaction()
      .execute((trx) =>
        createWorkspace(trx, refreshedOwner, { organisationId: organisation.id, name: 'East', timeZone: 'UTC' }),
      )

    const admins = await testDatabase.db
      .selectFrom('sync.workspace_member')
      .select(['user_id', 'role', 'via_ownership'])
      .where('workspace_id', '=', newWorkspace.id)
      .execute()
    expect(admins).toHaveLength(2)
    expect(admins.every((admin) => admin.role === WorkspaceRole.admin && admin.via_ownership)).toBe(true)
  })

  it('should refuse a workspace admin who is not an owner', async () => {
    const { organisation, workspace } = await createTestOrganisation(testDatabase.db)
    const admin = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })

    await expect(
      testDatabase.db
        .transaction()
        .execute((trx) =>
          createWorkspace(trx, admin.actor, { organisationId: organisation.id, name: 'West', timeZone: 'UTC' }),
        ),
    ).rejects.toThrow(ForbiddenError)
  })

  it('should refuse an owner of another organisation', async () => {
    const { organisation } = await createTestOrganisation(testDatabase.db)
    const other = await createTestOrganisation(testDatabase.db)

    await expect(
      testDatabase.db
        .transaction()
        .execute((trx) =>
          createWorkspace(trx, other.ownerActor, { organisationId: organisation.id, name: 'West', timeZone: 'UTC' }),
        ),
    ).rejects.toThrow(ForbiddenError)
  })
})
