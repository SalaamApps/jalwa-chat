import { OrganisationRole, WorkspaceRole } from '@jalwa/shared/roles'
import { describe, expect, it } from 'vitest'

import createOrganisation from '../../../../src/domains/organisations/createOrganisation.ts'
import HandleTakenError from '../../../../src/errors/HandleTakenError.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestUser from '../../../harness/factories/createTestUser.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const create = async (ownerUserId: string, handle: string) =>
  testDatabase.db.transaction().execute((trx) =>
    createOrganisation(trx, {
      ownerUserId,
      name: 'Greenfield School',
      handle,
      workspace: { name: 'North', timeZone: 'Europe/London' },
    }),
  )

describe('createOrganisation', () => {
  it('should make the caller its owner', async () => {
    const { organisation, owner } = await createTestOrganisation(testDatabase.db)

    const membership = await testDatabase.db
      .selectFrom('sync.organisation_member')
      .selectAll()
      .where('organisation_id', '=', organisation.id)
      .executeTakeFirstOrThrow()

    expect(membership).toMatchObject({ user_id: owner.id, role: OrganisationRole.owner, status: 'active' })
  })

  it('should make a first workspace with the owner as its admin through ownership', async () => {
    const { workspace, owner } = await createTestOrganisation(testDatabase.db)

    const membership = await testDatabase.db
      .selectFrom('sync.workspace_member')
      .selectAll()
      .where('workspace_id', '=', workspace.id)
      .executeTakeFirstOrThrow()

    expect(membership).toMatchObject({ user_id: owner.id, role: WorkspaceRole.admin, via_ownership: true })
  })

  it('should give the owner an admin_workspace row for the first workspace', async () => {
    const { workspace, owner } = await createTestOrganisation(testDatabase.db)

    const rows = await testDatabase.db
      .selectFrom('sync.admin_workspace')
      .selectAll()
      .where('workspace_id', '=', workspace.id)
      .execute()

    expect(rows).toEqual([expect.objectContaining({ user_id: owner.id, holds_all: true })])
  })

  it('should record the organisation and the workspace in the audit log', async () => {
    const { organisation } = await createTestOrganisation(testDatabase.db)

    const events = await testDatabase.db
      .selectFrom('app.audit_event')
      .select('action')
      .where('organisation_id', '=', organisation.id)
      .orderBy('created_at')
      .execute()

    expect(events.map((event) => event.action)).toEqual(['organisation.create', 'workspace.create'])
  })

  it('should refuse a handle another organisation uses', async () => {
    const user = await createTestUser(testDatabase.db)
    await create(user.id, 'taken-handle')

    await expect(create(user.id, 'taken-handle')).rejects.toThrow(HandleTakenError)
  })

  it('should give a handle to one of two requests that race for it', async () => {
    const user = await createTestUser(testDatabase.db)

    const results = await Promise.allSettled([create(user.id, 'racing-handle'), create(user.id, 'racing-handle')])

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    const rejected = results.find((result) => result.status === 'rejected')
    expect(rejected?.reason).toBeInstanceOf(HandleTakenError)
  })

  it('should leave nothing behind when the handle is taken', async () => {
    const user = await createTestUser(testDatabase.db)
    await create(user.id, 'rolled-back')
    const before = await testDatabase.db.selectFrom('app.workspace').select('id').execute()

    await create(user.id, 'rolled-back').catch(() => undefined)

    const after = await testDatabase.db.selectFrom('app.workspace').select('id').execute()
    expect(after).toHaveLength(before.length)
  })
})
