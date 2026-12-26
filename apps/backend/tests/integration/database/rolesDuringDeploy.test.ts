import { BUILT_IN_ROLE_ACTIONS, OWNER_WORKSPACE_ACTIONS } from '@jalwa/shared/permissions/roleActions'
import { BuiltInRole, OrganisationRole, WorkspaceRole } from '@jalwa/shared/roles'
import { sql } from 'kysely'
import { describe, expect, it } from 'vitest'

import addTestWorkspaceMember from '../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../harness/factories/createTestOrganisation.ts'
import createTestUser from '../../harness/factories/createTestUser.ts'
import setupTestDatabase from '../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const membershipOf = (workspaceId: string, userId: string) =>
  testDatabase.db
    .selectFrom('sync.workspace_member')
    .innerJoin('app.role', 'app.role.id', 'sync.workspace_member.role_id')
    .select(['app.role.built_in', 'sync.workspace_member.role_actions'])
    .where('sync.workspace_member.workspace_id', '=', workspaceId)
    .where('sync.workspace_member.user_id', '=', userId)
    .executeTakeFirstOrThrow()

// The backend from before roles were rows keeps serving for a moment while a deploy rolls out, writing only the role
describe('roles while a deploy rolls out', () => {
  it('should fill in the role of a membership the version from before adds', async () => {
    const { organisation, workspace } = await createTestOrganisation(testDatabase.db)
    const user = await createTestUser(testDatabase.db)
    await testDatabase.db
      .insertInto('sync.organisation_member')
      .values({ organisation_id: organisation.id, user_id: user.id, role: OrganisationRole.member })
      .execute()

    await sql`
      INSERT INTO sync.workspace_member (workspace_id, organisation_id, user_id, role)
      VALUES (${workspace.id}, ${organisation.id}, ${user.id}, ${WorkspaceRole.member})
    `.execute(testDatabase.db)

    expect(await membershipOf(workspace.id, user.id)).toEqual({
      built_in: BuiltInRole.member,
      role_actions: BUILT_IN_ROLE_ACTIONS.member,
    })
  })

  it('should follow a change of role the version from before makes', async () => {
    const { organisation, workspace } = await createTestOrganisation(testDatabase.db)
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })

    await testDatabase.db
      .updateTable('sync.workspace_member')
      .set({ role: WorkspaceRole.admin })
      .where('user_id', '=', member.userId)
      .execute()

    expect(await membershipOf(workspace.id, member.userId)).toEqual({
      built_in: BuiltInRole.admin,
      role_actions: BUILT_IN_ROLE_ACTIONS.admin,
    })
  })

  it('should give an organisation the version from before makes its built-in roles', async () => {
    const owner = await createTestUser(testDatabase.db)
    const organisation = await testDatabase.db
      .insertInto('app.organisation')
      .values({ name: 'Old School', handle: `old-${owner.id.slice(-12)}` })
      .returning('id')
      .executeTakeFirstOrThrow()
    const workspace = await testDatabase.db
      .insertInto('app.workspace')
      .values({ organisation_id: organisation.id, name: 'Main', time_zone: 'Europe/London' })
      .returning('id')
      .executeTakeFirstOrThrow()
    await testDatabase.db
      .insertInto('sync.organisation_member')
      .values({ organisation_id: organisation.id, user_id: owner.id, role: OrganisationRole.owner })
      .execute()

    await sql`
      INSERT INTO sync.workspace_member (workspace_id, organisation_id, user_id, role, via_ownership)
      VALUES (${workspace.id}, ${organisation.id}, ${owner.id}, ${WorkspaceRole.admin}, true)
    `.execute(testDatabase.db)

    expect(await membershipOf(workspace.id, owner.id)).toEqual({
      built_in: BuiltInRole.admin,
      role_actions: OWNER_WORKSPACE_ACTIONS,
    })
    const roles = await testDatabase.db
      .selectFrom('app.role')
      .select('built_in')
      .where('organisation_id', '=', organisation.id)
      .orderBy('built_in')
      .execute()
    expect(roles).toEqual([{ built_in: BuiltInRole.admin }, { built_in: BuiltInRole.member }])
  })
})
