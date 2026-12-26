import { OWNER_WORKSPACE_ACTIONS } from '@jalwa/shared/permissions/roleActions'
import { MemberStatus, OrganisationRole, RoleReach } from '@jalwa/shared/roles'
import { describe, expect, it } from 'vitest'

import loadActor from '../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../harness/factories/createTestOrganisation.ts'
import setupTestDatabase from '../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

describe('loadActor', () => {
  it('should load the organisations and workspaces a person belongs to', async () => {
    const { organisation, workspace, owner } = await createTestOrganisation(testDatabase.db)

    const actor = await loadActor(testDatabase.db, owner.id)

    expect(actor.organisations.get(organisation.id)).toEqual({
      role: OrganisationRole.owner,
      status: MemberStatus.active,
      readOnlyAt: null,
    })
    expect(actor.workspaces.get(workspace.id)).toEqual({
      organisationId: organisation.id,
      actions: new Set(OWNER_WORKSPACE_ACTIONS),
      reach: RoleReach.workspace,
      expiresAt: null,
      supportEnabled: true,
    })
  })

  it('should read the read-only time from the organisation itself', async () => {
    const { organisation, owner } = await createTestOrganisation(testDatabase.db)
    const readOnlyAt = new Date('2026-11-01T00:00:00Z')
    await testDatabase.db
      .updateTable('app.organisation')
      .set({ read_only_at: readOnlyAt })
      .where('id', '=', organisation.id)
      .execute()

    const actor = await loadActor(testDatabase.db, owner.id)

    expect(actor.organisations.get(organisation.id)?.readOnlyAt).toEqual(readOnlyAt)
  })

  it('should leave out a deleted workspace', async () => {
    const { workspace, owner } = await createTestOrganisation(testDatabase.db)
    await testDatabase.db
      .updateTable('app.workspace')
      .set({ deleted_at: new Date() })
      .where('id', '=', workspace.id)
      .execute()

    const actor = await loadActor(testDatabase.db, owner.id)

    expect(actor.workspaces.has(workspace.id)).toBe(false)
  })

  it('should carry a guest end date', async () => {
    const { organisation, workspace } = await createTestOrganisation(testDatabase.db)
    const expiresAt = new Date('2027-01-01T00:00:00Z')

    const guest = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      expiresAt,
    })

    expect(guest.actor.workspaces.get(workspace.id)?.expiresAt).toEqual(expiresAt)
  })
})
