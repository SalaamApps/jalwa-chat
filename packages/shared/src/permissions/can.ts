import { ACTION_TARGETS, type Action, READ_ACTIONS } from './actions.ts'
import type { Actor, ActorOrganisation, Target } from './Actor.ts'
import { ORGANISATION_ROLE_ACTIONS, ROOM_ROLE_ACTIONS } from './roleActions.ts'
import { MemberStatus } from '../roles.ts'

export const READ_ONLY_UPLOAD_GRACE_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

export type CanOptions = {
  now?: Date
  // Uploads from devices get a grace period after an organisation becomes read-only, since they may have been
  // written offline before it did. HTTP requests are only made online, so they get none. A scheduled message still
  // goes out, since its author wrote it while they could.
  via?: 'http' | 'upload' | 'scheduled'
}

const roleAllows = (actions: readonly Action[] | ReadonlySet<Action>, action: Action): boolean =>
  'has' in actions ? actions.has(action) : actions.includes(action)

const isOrganisationWritable = (organisation: ActorOrganisation, { now, via }: Required<CanOptions>): boolean => {
  if (!organisation.readOnlyAt) return true
  if (via === 'http') return false
  if (via === 'scheduled') return true
  return now.getTime() < organisation.readOnlyAt.getTime() + READ_ONLY_UPLOAD_GRACE_MS
}

/**
 * Whether the actor may take the action on the target. The one place that reads a role.
 *
 * Checks run in this order:
 * 1. The account's state. A suspended member, a guest past their end date, or a read-only organisation (for writes)
 *    is refused whatever the role.
 * 2. The scope of the role. An organisation role covers the organisation, a workspace role covers the workspace and
 *    every room in it, and a room role covers that room.
 *
 * @example
 * can(actor, 'room.edit', { type: 'room', organisationId, workspaceId, roomId })
 */
const can = (actor: Actor, action: Action, target: Target, options: CanOptions = {}): boolean => {
  const resolvedOptions = { now: options.now ?? new Date(), via: options.via ?? 'http' }

  if (ACTION_TARGETS[action] !== target.type) return false

  const organisation = actor.organisations.get(target.organisationId)
  if (!organisation) return false
  if (organisation.status === MemberStatus.suspended) return false
  if (!READ_ACTIONS.has(action) && !isOrganisationWritable(organisation, resolvedOptions)) return false

  if (target.type === 'organisation') return roleAllows(ORGANISATION_ROLE_ACTIONS[organisation.role], action)

  const workspace = actor.workspaces.get(target.workspaceId)
  if (!workspace) return false
  if (workspace.organisationId !== target.organisationId) return false
  if (workspace.expiresAt && workspace.expiresAt.getTime() <= resolvedOptions.now.getTime()) return false

  const workspaceActions = workspace.actions
  if (action === 'support.open' && !workspace.supportEnabled) return false
  if (target.type === 'workspace') return roleAllows(workspaceActions, action)

  // A room action needs the actor to be able to read the room: as a member of it, or through a workspace role that
  // reads every room
  const room = actor.rooms.get(target.roomId)
  const canReadRoom = Boolean(room) || roleAllows(workspaceActions, 'room.read_all')
  if (!canReadRoom) return false
  if (room && room.workspaceId !== target.workspaceId) return false

  if (roleAllows(workspaceActions, action)) return true
  return room ? roleAllows(ROOM_ROLE_ACTIONS[room.role], action) : false
}

export default can
