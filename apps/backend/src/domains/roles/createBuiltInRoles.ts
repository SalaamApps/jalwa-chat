import { BUILT_IN_ROLE_ACTIONS, BUILT_IN_ROLE_DEFAULTS } from '@jalwa/shared/permissions/roleActions'
import { BuiltInRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

// Gives a new organisation the built-in roles, with what they start with
const createBuiltInRoles = async (trx: Transaction<Database>, organisationId: string) => {
  await trx
    .insertInto('app.role')
    .values(
      Object.values(BuiltInRole).map((builtIn) => ({
        organisation_id: organisationId,
        built_in: builtIn,
        name: BUILT_IN_ROLE_DEFAULTS[builtIn].name,
        actions: [...BUILT_IN_ROLE_ACTIONS[builtIn]],
        reach: BUILT_IN_ROLE_DEFAULTS[builtIn].reach,
      })),
    )
    .execute()
}

export default createBuiltInRoles
