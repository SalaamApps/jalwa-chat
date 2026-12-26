import type { MemberStatus, OrganisationRole, RoleReach, RoomRole } from '../roles.ts'
import type { Action } from './actions.ts'

export type ActorOrganisation = {
  role: OrganisationRole
  status: MemberStatus
  readOnlyAt: Date | null
}

export type ActorWorkspace = {
  organisationId: string
  // What their role in the workspace allows, and whom its actions on people reach
  actions: ReadonlySet<Action>
  reach: RoleReach
  expiresAt: Date | null
  // Off, nobody in the workspace starts a conversation with its admins
  supportEnabled: boolean
}

export type ActorRoom = {
  workspaceId: string
  role: RoomRole
  // The history periods the person reads, when they were added from when they joined. Empty when they read it in full.
  periodIds: ReadonlySet<string> | null
}

/**
 * Every fact a permission check needs about the person acting, keyed by id. The backend loads it once per request.
 */
export type Actor = {
  userId: string
  organisations: ReadonlyMap<string, ActorOrganisation>
  workspaces: ReadonlyMap<string, ActorWorkspace>
  rooms: ReadonlyMap<string, ActorRoom>
}

export type Target =
  | { type: 'organisation'; organisationId: string }
  | { type: 'workspace'; organisationId: string; workspaceId: string }
  | { type: 'room'; organisationId: string; workspaceId: string; roomId: string }
