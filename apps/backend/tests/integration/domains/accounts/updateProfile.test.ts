import { describe, expect, it } from 'vitest'

import updateProfile from '../../../../src/domains/accounts/updateProfile.ts'
import createManagedAccount from '../../../../src/domains/members/createManagedAccount.ts'
import ManagedAccountError from '../../../../src/errors/ManagedAccountError.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('updateProfile', () => {
  it('should change the profile row and the name others see in every room', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })

    await testDatabase.db
      .transaction()
      .execute((trx) =>
        updateProfile(trx, member.userId, { name: 'Samira Khan', preferredName: 'Sam', title: 'Nurse' }),
      )

    const profile = await testDatabase.db
      .selectFrom('sync.user_profile')
      .selectAll()
      .where('user_id', '=', member.userId)
      .executeTakeFirstOrThrow()
    const memberRow = await testDatabase.db
      .selectFrom('sync.room_member')
      .select(['name', 'title'])
      .where('room_id', '=', room.id)
      .where('user_id', '=', member.userId)
      .executeTakeFirstOrThrow()
    expect(profile).toMatchObject({ name: 'Samira Khan', preferred_name: 'Sam', title: 'Nurse' })
    expect(memberRow).toEqual({ name: 'Sam', title: 'Nurse' })
  })

  it('should change the name an admin is mentioned by in the workspaces they run', async () => {
    const { workspace, owner } = await createTestOrganisation(testDatabase.db)
    const run = (changes: Parameters<typeof updateProfile>[2]) =>
      testDatabase.db.transaction().execute((trx) => updateProfile(trx, owner.id, changes))
    const readName = async () =>
      (
        await testDatabase.db
          .selectFrom('sync.admin_workspace')
          .select('name')
          .where('workspace_id', '=', workspace.id)
          .where('user_id', '=', owner.id)
          .executeTakeFirstOrThrow()
      ).name

    await run({ name: 'Samira Khan', preferredName: 'Sam' })
    expect(await readName()).toBe('Sam')

    await run({ preferredName: null })
    expect(await readName()).toBe('Samira Khan')
  })

  it('should keep fields left out, and clear a preferred name set to null', async () => {
    const { organisation, workspace } = await createTestOrganisation(testDatabase.db)
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    const run = (changes: Parameters<typeof updateProfile>[2]) =>
      testDatabase.db.transaction().execute((trx) => updateProfile(trx, member.userId, changes))

    await run({ name: 'Ali Raza', preferredName: 'Ali', title: 'Teacher' })
    await run({ preferredName: null })

    const user = await testDatabase.db
      .selectFrom('app.user')
      .select(['name', 'preferred_name', 'title'])
      .where('id', '=', member.userId)
      .executeTakeFirstOrThrow()
    expect(user).toEqual({ name: 'Ali Raza', preferred_name: null, title: 'Teacher' })
  })

  it('should refuse a managed account, whose organisation sets its name', async () => {
    const { workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const { userId } = await testDatabase.db
      .transaction()
      .execute((trx) =>
        createManagedAccount(trx, ownerActor, { workspaceId: workspace.id, name: 'Pupil', username: 'pupil' }),
      )

    await expect(
      testDatabase.db.transaction().execute((trx) => updateProfile(trx, userId, { name: 'Someone else' })),
    ).rejects.toThrow(ManagedAccountError)
  })
})
