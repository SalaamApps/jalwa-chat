import { WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import createManagedAccount from '../../../../src/domains/members/createManagedAccount.ts'
import addOwner from '../../../../src/domains/organisations/addOwner.ts'
import updateMemberProfile from '../../../../src/domains/members/updateMemberProfile.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import OtherOrganisationError from '../../../../src/errors/OtherOrganisationError.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const nameInRoom = (roomId: string, userId: string) =>
  testDatabase.db
    .selectFrom('sync.room_member')
    .select(['name', 'title'])
    .where('room_id', '=', roomId)
    .where('user_id', '=', userId)
    .executeTakeFirstOrThrow()

describe('updateMemberProfile', () => {
  it('should let an admin rename someone with an email, as rooms show it, and record who did', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })

    await run((trx) =>
      updateMemberProfile(trx, ownerActor, {
        organisationId: organisation.id,
        userId: member.userId,
        name: 'Sara Ahmed',
        preferredName: 'Auntie Umm Yusuf',
        title: 'Safeguarding lead',
      }),
    )

    const audit = await testDatabase.db
      .selectFrom('app.audit_event')
      .select('actor_user_id')
      .where('action', '=', 'member.update_profile')
      .where('subject_id', '=', member.userId)
      .executeTakeFirstOrThrow()
    expect(await nameInRoom(room.id, member.userId)).toEqual({ name: 'Auntie Umm Yusuf', title: 'Safeguarding lead' })
    expect(audit.actor_user_id).toBe(ownerActor.userId)
  })

  it('should still rename a managed account', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const { userId } = await run((trx) =>
      createManagedAccount(trx, ownerActor, {
        workspaceId: workspace.id,
        name: 'Ali Khan',
        username: 'ali',
        roomIds: [],
      }),
    )

    await run((trx) =>
      updateMemberProfile(trx, ownerActor, { organisationId: organisation.id, userId, name: 'Ali Raza' }),
    )

    const user = await testDatabase.db.selectFrom('app.user').select('name').where('id', '=', userId).executeTakeFirst()
    expect(user?.name).toBe('Ali Raza')
  })

  it('should leave the name of someone in another organisation too to them', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const other = await createTestOrganisation(testDatabase.db)
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    await addTestWorkspaceMember(testDatabase.db, {
      organisationId: other.organisation.id,
      workspaceId: other.workspace.id,
      userId: member.userId,
    })

    await expect(
      run((trx) =>
        updateMemberProfile(trx, ownerActor, { organisationId: organisation.id, userId: member.userId, name: 'X' }),
      ),
    ).rejects.toThrow(OtherOrganisationError)
  })

  it('should not let a workspace admin rename an owner, or a member rename anyone', async () => {
    const { organisation, workspace, owner } = await createTestOrganisation(testDatabase.db)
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
      run((trx) =>
        updateMemberProfile(trx, admin.actor, { organisationId: organisation.id, userId: owner.id, name: 'X' }),
      ),
    ).rejects.toThrow(ForbiddenError)
    await expect(
      run((trx) =>
        updateMemberProfile(trx, member.actor, { organisationId: organisation.id, userId: admin.userId, name: 'X' }),
      ),
    ).rejects.toThrow(ForbiddenError)
  })

  it('should let an owner rename another owner', async () => {
    const { organisation, workspace, owner, ownerActor } = await createTestOrganisation(testDatabase.db)
    const other = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    await run((trx) => addOwner(trx, ownerActor, { organisationId: organisation.id, userId: other.userId }))
    const otherOwner = await loadActor(testDatabase.db, other.userId)

    await run((trx) =>
      updateMemberProfile(trx, otherOwner, { organisationId: organisation.id, userId: owner.id, name: 'Olivia Hart' }),
    )

    const user = await testDatabase.db
      .selectFrom('app.user')
      .select('name')
      .where('id', '=', owner.id)
      .executeTakeFirst()
    expect(user?.name).toBe('Olivia Hart')
  })

  it('should refuse an admin of a workspace the person is not in', async () => {
    const { organisation, workspace } = await createTestOrganisation(testDatabase.db)
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    const otherWorkspace = await testDatabase.db
      .insertInto('app.workspace')
      .values({ organisation_id: organisation.id, name: 'Other', time_zone: 'UTC' })
      .returning('id')
      .executeTakeFirstOrThrow()
    const otherAdmin = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: otherWorkspace.id,
      role: WorkspaceRole.admin,
    })

    await expect(
      run((trx) =>
        updateMemberProfile(trx, otherAdmin.actor, {
          organisationId: organisation.id,
          userId: member.userId,
          name: 'X',
        }),
      ),
    ).rejects.toThrow(ForbiddenError)
  })
})
