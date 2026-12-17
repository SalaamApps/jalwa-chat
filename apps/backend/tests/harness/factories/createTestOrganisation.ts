import { randomBytes } from 'node:crypto'

import type { Kysely } from 'kysely'

import type { Database } from '../../../src/database/types.ts'
import createOrganisation from '../../../src/domains/organisations/createOrganisation.ts'
import loadActor from '../../../src/permissions/loadActor.ts'
import createTestUser from './createTestUser.ts'

/**
 * Makes an organisation the way sign-up does, with an owner and a first workspace, and returns the owner's actor. The
 * workspace has no quiet hours, so whether a push goes out doesn't hang on the time the tests run.
 */
const createTestOrganisation = async (db: Kysely<Database>, { ownerUserId }: { ownerUserId?: string } = {}) => {
  const owner = ownerUserId ? { id: ownerUserId } : await createTestUser(db, { name: 'Owner' })

  const { organisation, workspace } = await db.transaction().execute((trx) =>
    createOrganisation(trx, {
      ownerUserId: owner.id,
      name: 'Test School',
      handle: `test-${randomBytes(6).toString('hex')}`,
      workspace: { name: 'Main', timeZone: 'Europe/London' },
    }),
  )

  await db
    .updateTable('app.workspace')
    .set({ quiet_hours_start: null, quiet_hours_end: null })
    .where('id', '=', workspace.id)
    .execute()

  const ownerActor = await loadActor(db, owner.id)
  return { organisation, workspace, owner, ownerActor }
}

export default createTestOrganisation
