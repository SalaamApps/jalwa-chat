import { BuiltInRole, WorkspaceRole } from '@jalwa/shared/roles'
import { describe, expect, it } from 'vitest'

import builtInRoleId from '../../../src/domains/roles/builtInRoleId.ts'
import createTestOrganisation from '../../harness/factories/createTestOrganisation.ts'
import createTestUser from '../../harness/factories/createTestUser.ts'
import setupTestDatabase from '../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('tenancy constraints', () => {
  it('should refuse a workspace member row that names another organisation than its workspace', async () => {
    const { workspace } = await createTestOrganisation(testDatabase.db)
    const other = await createTestOrganisation(testDatabase.db)
    const user = await createTestUser(testDatabase.db)

    await expect(
      testDatabase.db
        .insertInto('sync.workspace_member')
        .values({
          workspace_id: workspace.id,
          organisation_id: other.organisation.id,
          user_id: user.id,
          role: WorkspaceRole.admin,
          role_id: builtInRoleId(other.organisation.id, BuiltInRole.admin),
        })
        .execute(),
    ).rejects.toThrow(/workspace_member_workspace_organisation_fkey/)
  })
})
