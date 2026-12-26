import { BuiltInRole, MemberStatus, WorkspaceRole } from '@jalwa/shared/roles'
import { describe, expect, it } from 'vitest'

import projectAdminWorkspaces from '../../../../src/domains/projections/projectAdminWorkspaces.ts'
import projectWorkspaceRoles from '../../../../src/domains/projections/projectWorkspaceRoles.ts'
import builtInRoleId from '../../../../src/domains/roles/builtInRoleId.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const getAdminUserIds = async (workspaceId: string) => {
  const rows = await testDatabase.db
    .selectFrom('sync.admin_workspace')
    .select('user_id')
    .where('workspace_id', '=', workspaceId)
    .execute()
  return rows.map((row) => row.user_id).toSorted()
}

describe('projectAdminWorkspaces', () => {
  it('should give a row to every admin and none to members', async () => {
    const { organisation, workspace, owner } = await createTestOrganisation(testDatabase.db)
    const admin = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })
    await addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id })

    expect(await getAdminUserIds(workspace.id)).toEqual([owner.id, admin.userId].toSorted())
  })

  it('should change nothing when run twice', async () => {
    const { workspace } = await createTestOrganisation(testDatabase.db)
    const before = await testDatabase.db
      .selectFrom('sync.admin_workspace')
      .selectAll()
      .where('workspace_id', '=', workspace.id)
      .execute()

    await testDatabase.db.transaction().execute((trx) => projectAdminWorkspaces(trx, { workspaceId: workspace.id }))

    const after = await testDatabase.db
      .selectFrom('sync.admin_workspace')
      .selectAll()
      .where('workspace_id', '=', workspace.id)
      .execute()
    expect(after).toEqual(before)
  })

  it('should remove the row of an admin who is demoted', async () => {
    const { organisation, workspace, owner } = await createTestOrganisation(testDatabase.db)
    const admin = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })

    await testDatabase.db
      .updateTable('sync.workspace_member')
      .set({ role_id: builtInRoleId(organisation.id, BuiltInRole.member) })
      .where('user_id', '=', admin.userId)
      .execute()
    await testDatabase.db.transaction().execute(async (trx) => {
      await projectWorkspaceRoles(trx, { organisationId: organisation.id })
      await projectAdminWorkspaces(trx, { workspaceId: workspace.id })
    })

    expect(await getAdminUserIds(workspace.id)).toEqual([owner.id])
  })

  it('should give no row to an admin guest whose end date has passed', async () => {
    const { organisation, workspace, owner } = await createTestOrganisation(testDatabase.db)
    await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
      expiresAt: new Date(Date.now() - 1000),
    })

    expect(await getAdminUserIds(workspace.id)).toEqual([owner.id])
  })

  it('should give no row to a suspended admin', async () => {
    const { organisation, workspace, owner } = await createTestOrganisation(testDatabase.db)
    await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
      status: MemberStatus.suspended,
    })

    expect(await getAdminUserIds(workspace.id)).toEqual([owner.id])
  })

  it('should not fail when two transactions project the same workspace at once', async () => {
    const { workspace } = await createTestOrganisation(testDatabase.db)
    await testDatabase.db.deleteFrom('sync.admin_workspace').where('workspace_id', '=', workspace.id).execute()

    await Promise.all([
      testDatabase.db.transaction().execute((trx) => projectAdminWorkspaces(trx, { workspaceId: workspace.id })),
      testDatabase.db.transaction().execute((trx) => projectAdminWorkspaces(trx, { workspaceId: workspace.id })),
    ])

    expect(await getAdminUserIds(workspace.id)).toHaveLength(1)
  })
})
