import { describe, expect, it } from 'vitest'

import setOrganisationReadOnly from '../../../../src/domains/organisations/setOrganisationReadOnly.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const set = (organisationId: string, readOnly: boolean) =>
  testDatabase.db.transaction().execute((trx) => setOrganisationReadOnly(trx, { organisationId, readOnly }))

describe('setOrganisationReadOnly', () => {
  it('should copy the time onto every member row, and clear it again', async () => {
    const { organisation } = await createTestOrganisation(testDatabase.db)

    const readOnlyAt = await set(organisation.id, true)
    const members = await testDatabase.db
      .selectFrom('sync.organisation_member')
      .select('organisation_read_only_at')
      .where('organisation_id', '=', organisation.id)
      .execute()
    expect(members.every((member) => member.organisation_read_only_at?.getTime() === readOnlyAt?.getTime())).toBe(true)

    await set(organisation.id, false)
    const cleared = await testDatabase.db
      .selectFrom('sync.organisation_member')
      .select('organisation_read_only_at')
      .where('organisation_id', '=', organisation.id)
      .execute()
    expect(cleared.every((member) => member.organisation_read_only_at === null)).toBe(true)
  })

  it('should keep the first time when made read-only twice, since the grace period counts from it', async () => {
    const { organisation } = await createTestOrganisation(testDatabase.db)

    const first = await set(organisation.id, true)
    const second = await set(organisation.id, true)

    expect(second).toEqual(first)
  })
})
