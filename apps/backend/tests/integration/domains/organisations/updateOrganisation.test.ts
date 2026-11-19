import { randomBytes } from 'node:crypto'

import { WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import signInWithPassword from '../../../../src/domains/accounts/signInWithPassword.ts'
import createManagedAccount from '../../../../src/domains/members/createManagedAccount.ts'
import inviteMember from '../../../../src/domains/members/inviteMember.ts'
import updateOrganisation from '../../../../src/domains/organisations/updateOrganisation.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import HandleTakenError from '../../../../src/errors/HandleTakenError.ts'
import InvalidCredentialsError from '../../../../src/errors/InvalidCredentialsError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestUser from '../../../harness/factories/createTestUser.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
  testDatabase.db.transaction().execute(action)

const makeHandle = () => `renamed-${randomBytes(4).toString('hex')}`

describe('updateOrganisation', () => {
  it('should rename an organisation, renaming its pending invites too', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const invitee = await createTestUser(testDatabase.db)
    await run((trx) =>
      inviteMember(trx, ownerActor, {
        workspaceId: workspace.id,
        email: invitee.email ?? '',
        role: WorkspaceRole.member,
      }),
    )

    const renamed = await run((trx) =>
      updateOrganisation(trx, ownerActor, { organisationId: organisation.id, name: 'Greenfield Academy' }),
    )

    expect(renamed.name).toBe('Greenfield Academy')
    const invite = await testDatabase.db
      .selectFrom('sync.pending_invite')
      .select('organisation_name')
      .where('user_id', '=', invitee.id)
      .executeTakeFirstOrThrow()
    expect(invite.organisation_name).toBe('Greenfield Academy')
  })

  it('should sign managed accounts in with the new handle and no longer the old one', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const { slip } = await run((trx) =>
      createManagedAccount(trx, ownerActor, { workspaceId: workspace.id, name: 'Ali Khan', username: 'ali' }),
    )
    const handle = makeHandle()

    await run((trx) => updateOrganisation(trx, ownerActor, { organisationId: organisation.id, handle }))

    await expect(
      signInWithPassword(testDatabase.db, { handle, username: 'ali', password: slip.password }),
    ).resolves.toBeTruthy()
    await expect(
      signInWithPassword(testDatabase.db, { handle: organisation.handle, username: 'ali', password: slip.password }),
    ).rejects.toThrow(InvalidCredentialsError)
  })

  it('should refuse a handle another organisation uses', async () => {
    const first = await createTestOrganisation(testDatabase.db)
    const second = await createTestOrganisation(testDatabase.db)

    await expect(
      run((trx) =>
        updateOrganisation(trx, second.ownerActor, {
          organisationId: second.organisation.id,
          handle: first.organisation.handle,
        }),
      ),
    ).rejects.toThrow(HandleTakenError)
  })

  it('should refuse a workspace admin who is not an owner', async () => {
    const { organisation, workspace } = await createTestOrganisation(testDatabase.db)
    const admin = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })
    const adminActor = await loadActor(testDatabase.db, admin.userId)

    await expect(
      run((trx) => updateOrganisation(trx, adminActor, { organisationId: organisation.id, name: 'Taken over' })),
    ).rejects.toThrow(ForbiddenError)
  })
})
