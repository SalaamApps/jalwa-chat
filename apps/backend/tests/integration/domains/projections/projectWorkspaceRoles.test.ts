import { BUILT_IN_ROLE_ACTIONS, OWNER_WORKSPACE_ACTIONS } from '@jalwa/shared/permissions/roleActions'
import { BuiltInRole, RoleReach, WorkspaceRole } from '@jalwa/shared/roles'
import { describe, expect, it } from 'vitest'

import projectWorkspaceRoles from '../../../../src/domains/projections/projectWorkspaceRoles.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const membershipOf = (userId: string) =>
  testDatabase.db
    .selectFrom('sync.workspace_member')
    .select(['role', 'role_actions', 'role_reach'])
    .where('user_id', '=', userId)
    .executeTakeFirstOrThrow()

describe('projectWorkspaceRoles', () => {
  it('should give a new organisation the built-in roles, with what they start with', async () => {
    const { organisation } = await createTestOrganisation(testDatabase.db)

    const roles = await testDatabase.db
      .selectFrom('app.role')
      .select(['built_in', 'name', 'actions', 'reach'])
      .where('organisation_id', '=', organisation.id)
      .orderBy('built_in')
      .execute()

    expect(roles).toEqual([
      { built_in: BuiltInRole.admin, name: 'Admin', actions: BUILT_IN_ROLE_ACTIONS.admin, reach: RoleReach.workspace },
      {
        built_in: BuiltInRole.manager,
        name: 'Manager',
        actions: BUILT_IN_ROLE_ACTIONS.manager,
        reach: RoleReach.sharedRooms,
      },
      {
        built_in: BuiltInRole.member,
        name: 'Standard user',
        actions: BUILT_IN_ROLE_ACTIONS.member,
        reach: RoleReach.workspace,
      },
    ])
  })

  it('should copy a change to the role onto its memberships, with the old role column in step', async () => {
    const { organisation, workspace } = await createTestOrganisation(testDatabase.db)
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    expect(await membershipOf(member.userId)).toEqual({
      role: WorkspaceRole.member,
      role_actions: BUILT_IN_ROLE_ACTIONS.member,
      role_reach: RoleReach.workspace,
    })

    await testDatabase.db
      .updateTable('app.role')
      .set({ actions: ['room.read_all', 'member.list'], reach: RoleReach.sharedRooms })
      .where('organisation_id', '=', organisation.id)
      .where('built_in', '=', BuiltInRole.member)
      .execute()
    await testDatabase.db
      .transaction()
      .execute((trx) => projectWorkspaceRoles(trx, { organisationId: organisation.id }))

    expect(await membershipOf(member.userId)).toEqual({
      role: WorkspaceRole.admin,
      role_actions: ['room.read_all', 'member.list'],
      role_reach: RoleReach.sharedRooms,
    })
  })

  it('should let an owner do everything an admin starts with, whatever the admin role says', async () => {
    const { organisation, owner } = await createTestOrganisation(testDatabase.db)

    await testDatabase.db
      .updateTable('app.role')
      .set({ actions: ['support.open'] })
      .where('organisation_id', '=', organisation.id)
      .where('built_in', '=', BuiltInRole.admin)
      .execute()
    await testDatabase.db
      .transaction()
      .execute((trx) => projectWorkspaceRoles(trx, { organisationId: organisation.id }))

    expect(await membershipOf(owner.id)).toEqual({
      role: WorkspaceRole.admin,
      role_actions: OWNER_WORKSPACE_ACTIONS,
      role_reach: RoleReach.workspace,
    })
  })
})
