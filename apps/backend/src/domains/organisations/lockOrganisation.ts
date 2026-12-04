import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'

/**
 * Locks the organisation's row until the transaction ends. Adding an owner reads the workspaces, and adding a
 * workspace reads the owners. Without the lock, each could miss what the other is adding, leaving an owner out of a
 * workspace. Removing an owner and an owner deleting their account read who the other owners are, so two at once
 * can't leave the organisation with none.
 */
const lockOrganisation = async (trx: Transaction<Database>, organisationId: string) => {
  const organisation = await trx
    .selectFrom('app.organisation')
    .select('id')
    .where('id', '=', organisationId)
    .where('deleted_at', 'is', null)
    .forUpdate()
    .executeTakeFirst()

  if (!organisation) throw new NotFoundError('organisation')
}

export default lockOrganisation
