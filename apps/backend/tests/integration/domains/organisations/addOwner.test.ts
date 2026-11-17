import { OrganisationRole, WorkspaceRole } from '@jalwa/shared/roles'
import { describe, expect, it } from 'vitest'

import addOwner from '../../../../src/domains/organisations/addOwner.ts'
import createWorkspace from '../../../../src/domains/workspaces/createWorkspace.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import NotFoundError from '../../../../src/errors/NotFoundError.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestUser from '../../../harness/factories/createTestUser.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('addOwner', () => {
  it('should make a member an owner and an admin of every workspace, through ownership', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const secondWorkspace = await testDatabase.db
      .transaction()
      .execute((trx) =>
        createWorkspace(trx, ownerActor, { organisationId: organisation.id, name: 'B', timeZone: 'UTC' }),
      )
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })

    await testDatabase.db
      .transaction()
      .execute((trx) => addOwner(trx, ownerActor, { organisationId: organisation.id, userId: member.userId }))

    const organisationMember = await testDatabase.db
      .selectFrom('sync.organisation_member')
      .select('role')
      .where('user_id', '=', member.userId)
      .executeTakeFirstOrThrow()
    expect(organisationMember.role).toBe(OrganisationRole.owner)

    const workspaceMembers = await testDatabase.db
      .selectFrom('sync.workspace_member')
      .select(['workspace_id', 'role', 'via_ownership'])
      .where('user_id', '=', member.userId)
      .orderBy('workspace_id')
      .execute()
    expect(workspaceMembers).toEqual(
      [workspace.id, secondWorkspace.id].toSorted().map((workspaceId) => ({
        workspace_id: workspaceId,
        role: WorkspaceRole.admin,
        via_ownership: true,
      })),
    )

    const adminWorkspaces = await testDatabase.db
      .selectFrom('sync.admin_workspace')
      .select('workspace_id')
      .where('user_id', '=', member.userId)
      .execute()
    expect(adminWorkspaces).toHaveLength(2)
  })

  it('should refuse a workspace admin who is not an owner', async () => {
    const { organisation, workspace } = await createTestOrganisation(testDatabase.db)
    const admin = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })

    await expect(
      testDatabase.db
        .transaction()
        .execute((trx) => addOwner(trx, admin.actor, { organisationId: organisation.id, userId: member.userId })),
    ).rejects.toThrow(ForbiddenError)
  })

  it('should refuse someone who is not in the organisation', async () => {
    const { organisation, ownerActor } = await createTestOrganisation(testDatabase.db)
    const stranger = await createTestUser(testDatabase.db)

    await expect(
      testDatabase.db
        .transaction()
        .execute((trx) => addOwner(trx, ownerActor, { organisationId: organisation.id, userId: stranger.id })),
    ).rejects.toThrow(NotFoundError)
  })
})
