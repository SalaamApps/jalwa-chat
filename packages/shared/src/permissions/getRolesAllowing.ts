import { OrganisationRole, RoomRole, WorkspaceRole } from '../roles.ts'
import type { Action } from './actions.ts'
import { ORGANISATION_ROLE_ACTIONS, ROOM_ROLE_ACTIONS, WORKSPACE_ROLE_ACTIONS } from './roleActions.ts'

/**
 * The roles whose table includes the action. Queries that decide who gets a projected row filter by these, so they
 * follow the role tables rather than naming a role.
 *
 * @example
 * // Everyone who reads every room of a workspace
 * db.selectFrom('sync.workspace_member').where('role', 'in', getWorkspaceRolesAllowing('room.read_all'))
 */
export const getWorkspaceRolesAllowing = (action: Action): WorkspaceRole[] =>
  Object.values(WorkspaceRole).filter((role) => (WORKSPACE_ROLE_ACTIONS[role] as readonly Action[]).includes(action))

export const getOrganisationRolesAllowing = (action: Action): OrganisationRole[] =>
  Object.values(OrganisationRole).filter((role) =>
    (ORGANISATION_ROLE_ACTIONS[role] as readonly Action[]).includes(action),
  )

export const getRoomRolesAllowing = (action: Action): RoomRole[] =>
  Object.values(RoomRole).filter((role) => (ROOM_ROLE_ACTIONS[role] as readonly Action[]).includes(action))
