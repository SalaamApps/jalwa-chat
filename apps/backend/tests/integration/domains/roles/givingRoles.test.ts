import { BUILT_IN_ROLE_ACTIONS } from '@jalwa/shared/permissions/roleActions'
import { BuiltInRole, RoleReach, WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import exportMembersCsv from '../../../../src/domains/imports/exportMembersCsv.ts'
import prepareMemberImport from '../../../../src/domains/imports/prepareMemberImport.ts'
import acceptInvite from '../../../../src/domains/members/acceptInvite.ts'
import createManagedAccount from '../../../../src/domains/members/createManagedAccount.ts'
import inviteMember from '../../../../src/domains/members/inviteMember.ts'
import setWorkspaceRole from '../../../../src/domains/members/setWorkspaceRole.ts'
import projectWorkspaceRoles from '../../../../src/domains/projections/projectWorkspaceRoles.ts'
import listWorkspaceRoles from '../../../../src/domains/roles/listWorkspaceRoles.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestUser from '../../../harness/factories/createTestUser.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
  testDatabase.db.transaction().execute(action)

const setUp = async () => {
  const { organisation, workspace, owner, ownerActor } = await createTestOrganisation(testDatabase.db)
  const roles = await listWorkspaceRoles(testDatabase.db, ownerActor, { workspaceId: workspace.id })
  const roleId = (builtIn: BuiltInRole) => roles.find((role) => role.built_in === builtIn)?.id ?? ''
  const add = (builtInRole = BuiltInRole.member) =>
    addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id, builtInRole })
  const membershipOf = (userId: string) =>
    testDatabase.db
      .selectFrom('sync.workspace_member')
      .select(['role_id', 'role', 'role_actions'])
      .where('workspace_id', '=', workspace.id)
      .where('user_id', '=', userId)
      .executeTakeFirstOrThrow()
  return { organisation, workspace, owner, ownerActor, roles, roleId, add, membershipOf }
}

describe('giving roles', () => {
  it('should list the built-in roles in order', async () => {
    const { roles } = await setUp()

    expect(roles.map((role) => role.name)).toEqual(['Admin', 'Manager', 'Standard user'])
  })

  it('should make someone a manager by the role, and still take a role by name from an older app', async () => {
    const { workspace, ownerActor, roleId, add, membershipOf } = await setUp()
    const mo = await add()

    await run((trx) =>
      setWorkspaceRole(trx, ownerActor, {
        workspaceId: workspace.id,
        userId: mo.userId,
        roleId: roleId(BuiltInRole.manager),
      }),
    )
    expect(await membershipOf(mo.userId)).toEqual({
      role_id: roleId(BuiltInRole.manager),
      role: WorkspaceRole.member,
      role_actions: BUILT_IN_ROLE_ACTIONS.manager,
    })

    await run((trx) =>
      setWorkspaceRole(trx, ownerActor, { workspaceId: workspace.id, userId: mo.userId, role: WorkspaceRole.admin }),
    )
    expect(await membershipOf(mo.userId)).toMatchObject({
      role_id: roleId(BuiltInRole.admin),
      role: WorkspaceRole.admin,
    })
  })

  it('should give and take away only roles whose every action the giver holds', async () => {
    const { organisation, workspace, roleId, add } = await setUp()
    const [giver, admin, mo] = await Promise.all([add(), add(BuiltInRole.admin), add()])
    // A role that may change roles, and nothing an admin's role reading every room comes with
    const ownRole = await testDatabase.db
      .insertInto('app.role')
      .values({
        organisation_id: organisation.id,
        name: 'Head of Year',
        actions: ['member.list', 'member.set_role', 'room.create', 'support.open'],
        reach: RoleReach.workspace,
      })
      .returning('id')
      .executeTakeFirstOrThrow()
    await run(async (trx) => {
      await trx
        .updateTable('sync.workspace_member')
        .set({ role_id: ownRole.id })
        .where('user_id', '=', giver.userId)
        .execute()
      await projectWorkspaceRoles(trx, { organisationId: organisation.id, userIds: [giver.userId] })
    })
    const giverActor = await loadActor(testDatabase.db, giver.userId)
    const give = (userId: string, builtIn: BuiltInRole) =>
      run((trx) => setWorkspaceRole(trx, giverActor, { workspaceId: workspace.id, userId, roleId: roleId(builtIn) }))

    await expect(give(mo.userId, BuiltInRole.admin)).rejects.toThrow(ForbiddenError)
    await expect(give(admin.userId, BuiltInRole.member)).rejects.toThrow(ForbiddenError)
    await expect(give(mo.userId, BuiltInRole.member)).resolves.toBeUndefined()
  })

  it('should refuse to invite or import someone with a role the inviter’s own doesn’t hold everything of', async () => {
    const { organisation, workspace, roleId, add } = await setUp()
    const inviter = await add()
    const ownRole = await testDatabase.db
      .insertInto('app.role')
      .values({
        organisation_id: organisation.id,
        name: 'Office',
        actions: ['member.invite', 'support.open'],
        reach: RoleReach.workspace,
      })
      .returning('id')
      .executeTakeFirstOrThrow()
    await run(async (trx) => {
      await trx
        .updateTable('sync.workspace_member')
        .set({ role_id: ownRole.id })
        .where('user_id', '=', inviter.userId)
        .execute()
      await projectWorkspaceRoles(trx, { organisationId: organisation.id, userIds: [inviter.userId] })
    })
    const inviterActor = await loadActor(testDatabase.db, inviter.userId)
    const invite = (builtIn: BuiltInRole) =>
      run((trx) =>
        inviteMember(trx, inviterActor, {
          workspaceId: workspace.id,
          email: `${builtIn}-office@example.com`,
          roleId: roleId(builtIn),
        }),
      )

    await expect(invite(BuiltInRole.admin)).rejects.toThrow(ForbiddenError)
    await expect(invite(BuiltInRole.member)).resolves.toMatchObject({ role_id: roleId(BuiltInRole.member) })
    const { rows } = await prepareMemberImport(testDatabase.db, inviterActor, {
      workspaceId: workspace.id,
      csv: 'name,email,role\nPat,pat-office@example.com,Admin',
    })
    expect(rows[0]?.problems).toEqual(['You cannot give that role.'])
  })

  it('should not list the roles to someone who neither lists nor invites people', async () => {
    const { workspace, add } = await setUp()
    const mo = await add()

    await expect(listWorkspaceRoles(testDatabase.db, mo.actor, { workspaceId: workspace.id })).rejects.toThrow(
      ForbiddenError,
    )
  })

  it('should give a managed account a new password when its new role allows more', async () => {
    const { workspace, ownerActor, roleId } = await setUp()
    const account = await run((trx) =>
      createManagedAccount(trx, ownerActor, { workspaceId: workspace.id, name: 'Ali', username: 'ali-role' }),
    )
    const give = (builtIn: BuiltInRole) =>
      run((trx) =>
        setWorkspaceRole(trx, ownerActor, {
          workspaceId: workspace.id,
          userId: account.userId,
          roleId: roleId(builtIn),
        }),
      )

    expect(await give(BuiltInRole.manager)).toMatchObject({ slip: { username: 'ali-role' } })
    expect(await give(BuiltInRole.member)).toBeUndefined()
  })

  it('should give a managed account a new password when its new role reaches more people with the same actions', async () => {
    const { organisation, workspace, ownerActor, roleId } = await setUp()
    const account = await run((trx) =>
      createManagedAccount(trx, ownerActor, { workspaceId: workspace.id, name: 'Ali', username: 'ali-reach' }),
    )
    const everywhere = await testDatabase.db
      .insertInto('app.role')
      .values({
        organisation_id: organisation.id,
        name: 'Head of School',
        actions: [...BUILT_IN_ROLE_ACTIONS.manager],
        reach: RoleReach.workspace,
      })
      .returning('id')
      .executeTakeFirstOrThrow()
    const give = (id: string) =>
      run((trx) => setWorkspaceRole(trx, ownerActor, { workspaceId: workspace.id, userId: account.userId, roleId: id }))

    await give(roleId(BuiltInRole.manager))
    expect(await give(everywhere.id)).toMatchObject({ slip: { username: 'ali-reach' } })
  })

  it('should invite someone with a role, show its name to them, and give it when they accept', async () => {
    const { workspace, ownerActor, roleId, membershipOf } = await setUp()
    const user = await createTestUser(testDatabase.db)

    const invite = await run((trx) =>
      inviteMember(trx, ownerActor, {
        workspaceId: workspace.id,
        email: user.email ?? '',
        roleId: roleId(BuiltInRole.manager),
      }),
    )
    const pending = await testDatabase.db
      .selectFrom('sync.pending_invite')
      .select(['role', 'role_name'])
      .where('id', '=', invite.id)
      .executeTakeFirstOrThrow()
    expect(pending).toEqual({ role: WorkspaceRole.member, role_name: 'Manager' })

    await run((trx) => acceptInvite(trx, { userId: user.id, inviteId: invite.id }))
    expect(await membershipOf(user.id)).toMatchObject({ role_id: roleId(BuiltInRole.manager) })
  })

  it('should accept an invite the version from before wrote, by the built-in its role names', async () => {
    const { organisation, workspace, owner, roleId, membershipOf } = await setUp()
    const user = await createTestUser(testDatabase.db)
    const invite = await testDatabase.db
      .insertInto('app.invite')
      .values({
        organisation_id: organisation.id,
        workspace_id: workspace.id,
        email: user.email ?? '',
        role: WorkspaceRole.admin,
        invited_by_user_id: owner.id,
        expires_at: new Date(Date.now() + 60_000),
      })
      .returning('id')
      .executeTakeFirstOrThrow()

    await run((trx) => acceptInvite(trx, { userId: user.id, inviteId: invite.id }))

    expect(await membershipOf(user.id)).toMatchObject({ role_id: roleId(BuiltInRole.admin), role: WorkspaceRole.admin })
  })

  it('should read an import’s roles by name, and refuse one a managed account can’t start with', async () => {
    const { workspace, ownerActor, roleId } = await setUp()
    const csv = [
      'name,email,username,role',
      'Hana,hana-import@example.com,,manager',
      'Jo,jo-import@example.com,,Standard user',
      'Pat,pat-import@example.com,,Caretaker',
      'Ali,,ali-import,Manager',
    ].join('\n')

    const { rows } = await prepareMemberImport(testDatabase.db, ownerActor, { workspaceId: workspace.id, csv })

    expect(rows.map((row) => [row.roleId, row.problems])).toEqual([
      [roleId(BuiltInRole.manager), []],
      [roleId(BuiltInRole.member), []],
      [undefined, ['The role is one of Admin, Manager, Standard user.']],
      [roleId(BuiltInRole.manager), ['A managed account starts as a standard user. Change its role on its page.']],
    ])
  })

  it('should export each person’s role by its name', async () => {
    const { workspace, ownerActor, add } = await setUp()
    await add(BuiltInRole.manager)

    const csv = await exportMembersCsv(testDatabase.db, ownerActor, { workspaceId: workspace.id })

    expect(csv).toContain(',Manager,')
  })
})
