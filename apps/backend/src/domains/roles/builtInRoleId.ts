import type { BuiltInRole } from '@jalwa/shared/roles'
import { type RawBuilder, sql } from 'kysely'

// The id of one of the organisation's built-in roles, as a subquery to write into a membership
const builtInRoleId = (organisationId: string, builtIn: BuiltInRole): RawBuilder<string> =>
  sql<string>`(SELECT id FROM app.role WHERE organisation_id = ${organisationId} AND built_in = ${builtIn})`

export default builtInRoleId
