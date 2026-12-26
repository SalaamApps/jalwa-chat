import { OrganisationRole, RoomRole } from '../roles.ts'
import type { Action } from './actions.ts'
import { ORGANISATION_ROLE_ACTIONS, ROOM_ROLE_ACTIONS } from './roleActions.ts'

/**
 * The roles whose table includes the action. Queries that decide who gets a projected row filter by these, so they
 * follow the role tables rather than naming a role. Workspace roles are rows, so their queries ask the role's actions,
 * copied onto each workspace membership as role_actions, instead.
 *
 * @example
 * // Everyone in a room who may review anyone's task response
 * db.selectFrom('sync.room_member').where('role', 'in', getRoomRolesAllowing('todo.review_any'))
 */
export const getOrganisationRolesAllowing = (action: Action): OrganisationRole[] =>
  Object.values(OrganisationRole).filter((role) =>
    (ORGANISATION_ROLE_ACTIONS[role] as readonly Action[]).includes(action),
  )

export const getRoomRolesAllowing = (action: Action): RoomRole[] =>
  Object.values(RoomRole).filter((role) => (ROOM_ROLE_ACTIONS[role] as readonly Action[]).includes(action))
