import { BuiltInRole } from '@jalwa/shared/roles'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'

// An organisation's roles: admin, manager, standard user, then its own by name
const selectRoles = (db: DatabaseExecutor, organisationId: string) =>
  db
    .selectFrom('app.role')
    .select(['app.role.id', 'app.role.name', 'app.role.built_in', 'app.role.actions', 'app.role.reach'])
    .where('app.role.organisation_id', '=', organisationId)
    .where('app.role.deleted_at', 'is', null)
    .orderBy((eb) =>
      eb
        .case()
        .when('app.role.built_in', '=', BuiltInRole.admin)
        .then(0)
        .when('app.role.built_in', '=', BuiltInRole.manager)
        .then(1)
        .when('app.role.built_in', '=', BuiltInRole.member)
        .then(2)
        .else(3)
        .end(),
    )
    .orderBy('app.role.name')

export default selectRoles
