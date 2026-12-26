import { BUILT_IN_ROLE_ACTIONS } from '@jalwa/shared/permissions/roleActions'
import { BuiltInRole, RoleReach, WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import inviteMember from '../../../../src/domains/members/inviteMember.ts'
import setWorkspaceRole from '../../../../src/domains/members/setWorkspaceRole.ts'
import createRole from '../../../../src/domains/roles/createRole.ts'
import deleteRole from '../../../../src/domains/roles/deleteRole.ts'
import listOrganisationRoles from '../../../../src/domains/roles/listOrganisationRoles.ts'
import refreshRoleHolders from '../../../../src/domains/roles/refreshRoleHolders.ts'
import updateRole from '../../../../src/domains/roles/updateRole.ts'
import CannotRunWorkspaceError from '../../../../src/errors/CannotRunWorkspaceError.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import NotFoundError from '../../../../src/errors/NotFoundError.ts'
import RoleInUseError from '../../../../src/errors/RoleInUseError.ts'
import RoleNameTakenError from '../../../../src/errors/RoleNameTakenError.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestUser from '../../../harness/factories/createTestUser.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
  testDatabase.db.transaction().execute(action)

const HEAD_OF_YEAR = { name: 'Head of Year', actions: ['member.list', 'room.create'], reach: RoleReach.sharedRooms }

const setUp = async () => {
  const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
  const organisationId = organisation.id
  const add = (builtInRole = BuiltInRole.member) =>
    addTestWorkspaceMember(testDatabase.db, { organisationId, workspaceId: workspace.id, builtInRole })
  const make = (input = HEAD_OF_YEAR) => run((trx) => createRole(trx, ownerActor, { organisationId, ...input }))
  const change = (roleId: string, input: typeof HEAD_OF_YEAR) =>
    run((trx) => updateRole(trx, ownerActor, { organisationId, roleId, ...input }))
  const give = (userId: string, roleId: string) =>
    run((trx) => setWorkspaceRole(trx, ownerActor, { workspaceId: workspace.id, userId, roleId }))
  const membershipOf = (userId: string) =>
    testDatabase.db
      .selectFrom('sync.workspace_member')
      .select(['role', 'role_actions', 'role_reach'])
      .where('workspace_id', '=', workspace.id)
      .where('user_id', '=', userId)
      .executeTakeFirstOrThrow()
  return { organisationId, workspace, ownerActor, add, make, change, give, membershipOf }
}

describe('custom roles', () => {
  it('should let owners make a role, list it with how many people have it, and keep its name unique in any case', async () => {
    const { organisationId, ownerActor, add, make, give } = await setUp()
    const role = await make()
    const [hana, admin] = await Promise.all([add(), add(BuiltInRole.admin)])
    await give(hana.userId, role.id)

    await expect(make({ ...HEAD_OF_YEAR, name: 'head of year' })).rejects.toThrow(RoleNameTakenError)
    const roles = await listOrganisationRoles(testDatabase.db, ownerActor, { organisationId })
    expect(roles.map(({ name, people_count }) => [name, people_count])).toEqual([
      ['Admin', 1],
      ['Manager', 0],
      ['Standard user', 0],
      ['Head of Year', 1],
    ])
    await expect(listOrganisationRoles(testDatabase.db, admin.actor, { organisationId })).rejects.toThrow(
      ForbiddenError,
    )
  })

  it('should change what everyone with a role may do at once, and stop them running the workspace in the job when it stops reading every room', async () => {
    const { organisationId, workspace, add, change, membershipOf } = await setUp()
    const admin = await add(BuiltInRole.admin)
    const adminRole = await testDatabase.db
      .selectFrom('app.role')
      .select('id')
      .where('organisation_id', '=', organisationId)
      .where('built_in', '=', BuiltInRole.admin)
      .executeTakeFirstOrThrow()
    const actions = BUILT_IN_ROLE_ACTIONS.admin.filter((action) => action !== 'room.read_all')

    await change(adminRole.id, { name: 'Admin', actions, reach: RoleReach.workspace })
    const job = await testDatabase.db
      .selectFrom('app.job')
      .select('payload')
      .where('kind', '=', 'refresh_role_holders')
      .executeTakeFirstOrThrow()
    expect(job.payload).toEqual({ roleId: adminRole.id })
    // What they may do changes at once, as the backend checks it from the membership
    expect(await membershipOf(admin.userId)).toEqual({
      role: WorkspaceRole.member,
      role_actions: actions,
      role_reach: RoleReach.workspace,
    })
    const runsWorkspaceBefore = await testDatabase.db
      .selectFrom('sync.admin_workspace')
      .select('user_id')
      .where('workspace_id', '=', workspace.id)
      .execute()
    // What they read follows in the job
    expect(runsWorkspaceBefore).toHaveLength(2)

    await refreshRoleHolders(testDatabase.db, adminRole.id)
    const runsWorkspace = await testDatabase.db
      .selectFrom('sync.admin_workspace')
      .select('user_id')
      .where('workspace_id', '=', workspace.id)
      .execute()
    // Only the owner, who runs every workspace whatever their role says
    expect(runsWorkspace).toHaveLength(1)
  })

  it('should not let a role a linked account has start reading every room', async () => {
    const { workspace, add, make, change, give } = await setUp()
    const role = await make()
    const [parent, child] = await Promise.all([add(), add()])
    await give(child.userId, role.id)
    await testDatabase.db
      .updateTable('sync.workspace_member')
      .set({ linked_to_user_id: parent.userId })
      .where('workspace_id', '=', workspace.id)
      .where('user_id', '=', child.userId)
      .execute()

    await expect(
      change(role.id, { ...HEAD_OF_YEAR, actions: ['room.read_all'], reach: RoleReach.workspace }),
    ).rejects.toThrow(CannotRunWorkspaceError)
  })

  it('should show a waiting invite the role’s new name', async () => {
    const { workspace, ownerActor, make, change } = await setUp()
    const role = await make()
    const user = await createTestUser(testDatabase.db)
    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, { workspaceId: workspace.id, email: user.email ?? '', roleId: role.id }),
    )

    await change(role.id, { ...HEAD_OF_YEAR, name: 'Year lead' })

    const pending = await testDatabase.db
      .selectFrom('sync.pending_invite')
      .select('role_name')
      .where('id', '=', invite.id)
      .executeTakeFirstOrThrow()
    expect(pending.role_name).toBe('Year lead')
  })

  it('should delete a role nobody has, and keep the built-ins and roles people or invites have', async () => {
    const { organisationId, workspace, ownerActor, add, make, give } = await setUp()
    const [given, invited, unused] = await Promise.all([
      make(),
      make({ ...HEAD_OF_YEAR, name: 'Office' }),
      make({ ...HEAD_OF_YEAR, name: 'Caretaker' }),
    ])
    const mo = await add()
    await give(mo.userId, given.id)
    await run((trx) =>
      inviteMember(trx, ownerActor, { workspaceId: workspace.id, email: 'office@example.com', roleId: invited.id }),
    )
    const admin = await testDatabase.db
      .selectFrom('app.role')
      .select('id')
      .where('organisation_id', '=', organisationId)
      .where('built_in', '=', BuiltInRole.admin)
      .executeTakeFirstOrThrow()
    const remove = (roleId: string) => run((trx) => deleteRole(trx, ownerActor, { organisationId, roleId }))

    await expect(remove(admin.id)).rejects.toThrow(ForbiddenError)
    await expect(remove(given.id)).rejects.toThrow(RoleInUseError)
    await expect(remove(invited.id)).rejects.toThrow(RoleInUseError)
    await remove(unused.id)
    await expect(give(mo.userId, unused.id)).rejects.toThrow(NotFoundError)
  })
})
