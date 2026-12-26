import { OrganisationRole, WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import deleteAccount from '../../../../src/domains/accounts/deleteAccount.ts'
import setWorkspaceRole from '../../../../src/domains/members/setWorkspaceRole.ts'
import addOwner from '../../../../src/domains/organisations/addOwner.ts'
import removeOwner from '../../../../src/domains/organisations/removeOwner.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import NotFoundError from '../../../../src/errors/NotFoundError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

// Olivia and Omar both own the organisation
const setUp = async () => {
  const { organisation, workspace, ownerActor: olivia } = await createTestOrganisation(testDatabase.db)
  const addMember = (role?: WorkspaceRole) =>
    addTestWorkspaceMember(testDatabase.db, { organisationId: organisation.id, workspaceId: workspace.id, role })
  const { userId } = await addMember()
  await run((trx) => addOwner(trx, olivia, { organisationId: organisation.id, userId }))
  const omar = await loadActor(testDatabase.db, userId)
  const remove = (as: typeof olivia, removedUserId: string) =>
    run((trx) => removeOwner(trx, as, { organisationId: organisation.id, userId: removedUserId }))
  const ownersOf = async () => {
    const owners = await testDatabase.db
      .selectFrom('sync.organisation_member')
      .select('user_id')
      .where('organisation_id', '=', organisation.id)
      .where('role', '=', OrganisationRole.owner)
      .execute()
    return owners.map((owner) => owner.user_id)
  }
  return { workspace, olivia, omar, addMember, remove, ownersOf }
}

describe('removeOwner', () => {
  it('should make them a member of the organisation who still runs each workspace, until that changes too', async () => {
    const { workspace, olivia, omar, remove, ownersOf } = await setUp()

    await remove(olivia, omar.userId)

    expect(await ownersOf()).toEqual([olivia.userId])
    const after = await loadActor(testDatabase.db, omar.userId)
    expect(after.workspaces.get(workspace.id)?.actions.has('room.read_all')).toBe(true)

    await run((trx) =>
      setWorkspaceRole(trx, olivia, { workspaceId: workspace.id, userId: omar.userId, role: WorkspaceRole.member }),
    )
  })

  it('should refuse an owner removing themselves, anyone who is not an owner, and removing someone who is not one', async () => {
    const { olivia, omar, addMember, remove, ownersOf } = await setUp()
    const adam = await addMember(WorkspaceRole.admin)

    await expect(remove(omar, omar.userId)).rejects.toThrow(ForbiddenError)
    await expect(remove(adam.actor, omar.userId)).rejects.toThrow(ForbiddenError)
    await expect(remove(olivia, adam.userId)).rejects.toThrow(NotFoundError)
    expect(await ownersOf()).toHaveLength(2)
  })

  it('should keep an owner when two remove each other at once', async () => {
    const { olivia, omar, remove, ownersOf } = await setUp()

    const results = await Promise.allSettled([remove(olivia, omar.userId), remove(omar, olivia.userId)])

    expect(results.map((result) => result.status).toSorted()).toEqual(['fulfilled', 'rejected'])
    expect(await ownersOf()).toHaveLength(1)
  })

  it('should keep an owner when one deletes their account while removing the other, or both delete theirs', async () => {
    for (const second of ['remove', 'delete'] as const) {
      const { olivia, omar, remove, ownersOf } = await setUp()

      await Promise.allSettled([
        run((trx) => deleteAccount(trx, olivia)),
        second === 'remove' ? remove(olivia, omar.userId) : run((trx) => deleteAccount(trx, omar)),
      ])

      expect(await ownersOf()).toHaveLength(1)
    }
  })
})
