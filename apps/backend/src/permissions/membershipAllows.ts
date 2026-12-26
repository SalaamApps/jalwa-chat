import type { Action } from '@jalwa/shared/permissions/actions'
import { type RawBuilder, sql } from 'kysely'

/**
 * Whether a workspace membership's role allows the action, in SQL, from the actions projectWorkspaceRoles copied onto
 * it. Queries that decide who gets a projected row filter by this rather than naming a role.
 *
 * @example
 * // Everyone who reads every room of a workspace
 * db.selectFrom('sync.workspace_member').where(membershipAllows('sync.workspace_member.role_actions', 'room.read_all'))
 */
const membershipAllows = (column: string, action: Action): RawBuilder<boolean> =>
  sql<boolean>`${sql.ref(column)} ? ${action}`

export default membershipAllows
