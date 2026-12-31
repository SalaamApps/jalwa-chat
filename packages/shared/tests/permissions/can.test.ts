import { describe, expect, it } from 'vitest'

import type { Actor, ActorOrganisation, ActorRoom, ActorWorkspace, Target } from '../../src/permissions/Actor.ts'
import { ACTION_TARGETS, type Action } from '../../src/permissions/actions.ts'
import can from '../../src/permissions/can.ts'
import { BUILT_IN_ROLE_ACTIONS } from '../../src/permissions/roleActions.ts'
import { BuiltInRole, MemberStatus, OrganisationRole, RoleReach, RoomRole } from '../../src/roles.ts'

const ORGANISATION_ID = 'organisation-1'
const WORKSPACE_ID = 'workspace-1'
const ROOM_ID = 'room-1'
const NOW = new Date('2026-11-18T12:00:00Z')
const ONE_DAY_MS = 24 * 60 * 60 * 1000

const ORGANISATION: Target = { type: 'organisation', organisationId: ORGANISATION_ID }
const WORKSPACE: Target = { type: 'workspace', organisationId: ORGANISATION_ID, workspaceId: WORKSPACE_ID }
const ROOM: Target = { type: 'room', organisationId: ORGANISATION_ID, workspaceId: WORKSPACE_ID, roomId: ROOM_ID }

type ActorOverrides = {
  organisation?: Partial<ActorOrganisation> | null
  workspace?: Partial<ActorWorkspace> | null
  room?: Partial<ActorRoom> | null
}

const buildActor = ({ organisation = {}, workspace = {}, room = null }: ActorOverrides = {}): Actor => ({
  userId: 'user-1',
  organisations: new Map(
    organisation
      ? [
          [
            ORGANISATION_ID,
            { role: OrganisationRole.member, status: MemberStatus.active, readOnlyAt: null, ...organisation },
          ],
        ]
      : [],
  ),
  workspaces: new Map(
    workspace
      ? [
          [
            WORKSPACE_ID,
            {
              organisationId: ORGANISATION_ID,
              actions: new Set(BUILT_IN_ROLE_ACTIONS[BuiltInRole.member]),
              reach: RoleReach.workspace,
              expiresAt: null,
              supportEnabled: true,
              ...workspace,
            },
          ],
        ]
      : [],
  ),
  rooms: new Map(
    room ? [[ROOM_ID, { workspaceId: WORKSPACE_ID, role: RoomRole.member, periodIds: null, ...room }]] : [],
  ),
})

const OWNER = buildActor({
  organisation: { role: OrganisationRole.owner },
  workspace: { actions: new Set(BUILT_IN_ROLE_ACTIONS[BuiltInRole.admin]) },
})
const WORKSPACE_ADMIN = buildActor({ workspace: { actions: new Set(BUILT_IN_ROLE_ACTIONS[BuiltInRole.admin]) } })
const ROOM_ADMIN = buildActor({ room: { role: RoomRole.admin } })
const ROOM_MEMBER = buildActor({ room: {} })
const WORKSPACE_MEMBER_OUTSIDE_ROOM = buildActor()

const targetFor = (action: Action): Target => {
  const targetType = ACTION_TARGETS[action]
  if (targetType === 'organisation') return ORGANISATION
  if (targetType === 'workspace') return WORKSPACE
  return ROOM
}

// The expected answer for every action and role. A new action fails this test until it has a row.
const EXPECTED: Record<
  Action,
  Record<'owner' | 'workspaceAdmin' | 'roomAdmin' | 'roomMember' | 'outsider', boolean>
> = {
  'organisation.edit': { owner: true, workspaceAdmin: false, roomAdmin: false, roomMember: false, outsider: false },
  'organisation.manage_owners': {
    owner: true,
    workspaceAdmin: false,
    roomAdmin: false,
    roomMember: false,
    outsider: false,
  },
  'member.suspend': { owner: true, workspaceAdmin: false, roomAdmin: false, roomMember: false, outsider: false },
  'workspace.create': { owner: true, workspaceAdmin: false, roomAdmin: false, roomMember: false, outsider: false },
  'workspace.manage': { owner: true, workspaceAdmin: false, roomAdmin: false, roomMember: false, outsider: false },
  'workspace.edit': { owner: true, workspaceAdmin: true, roomAdmin: false, roomMember: false, outsider: false },
  'room.create': { owner: true, workspaceAdmin: true, roomAdmin: false, roomMember: false, outsider: false },
  'member.list': { owner: true, workspaceAdmin: true, roomAdmin: false, roomMember: false, outsider: false },
  'member.invite': { owner: true, workspaceAdmin: true, roomAdmin: false, roomMember: false, outsider: false },
  'member.manage_accounts': {
    owner: true,
    workspaceAdmin: true,
    roomAdmin: false,
    roomMember: false,
    outsider: false,
  },
  'member.link': { owner: true, workspaceAdmin: true, roomAdmin: false, roomMember: false, outsider: false },
  'member.remove': { owner: true, workspaceAdmin: true, roomAdmin: false, roomMember: false, outsider: false },
  'member.set_role': { owner: true, workspaceAdmin: true, roomAdmin: false, roomMember: false, outsider: false },
  'label.manage': { owner: true, workspaceAdmin: true, roomAdmin: false, roomMember: false, outsider: false },
  'room.list': { owner: true, workspaceAdmin: true, roomAdmin: false, roomMember: false, outsider: false },
  'activity.read': { owner: true, workspaceAdmin: true, roomAdmin: false, roomMember: false, outsider: false },
  'room.read_all': { owner: true, workspaceAdmin: true, roomAdmin: false, roomMember: false, outsider: false },
  'room.edit': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: false, outsider: false },
  'room.delete': { owner: true, workspaceAdmin: true, roomAdmin: false, roomMember: false, outsider: false },
  'room.label': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: false, outsider: false },
  'room.add_member': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: false, outsider: false },
  'room.remove_member': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: false, outsider: false },
  'room.set_admin': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: false, outsider: false },
  'room.read': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: true, outsider: false },
  'message.post': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: true, outsider: false },
  'message.post_in_broadcast': {
    owner: true,
    workspaceAdmin: true,
    roomAdmin: true,
    roomMember: false,
    outsider: false,
  },
  'message.mention_all': {
    owner: true,
    workspaceAdmin: true,
    roomAdmin: true,
    roomMember: false,
    outsider: false,
  },
  'message.react': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: true, outsider: false },
  'message.pin': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: false, outsider: false },
  'message.view_info_any': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: false, outsider: false },
  'poll.close_any': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: false, outsider: false },
  'label.manage_organisation': {
    owner: true,
    workspaceAdmin: false,
    roomAdmin: false,
    roomMember: false,
    outsider: false,
  },
  'role.manage': { owner: true, workspaceAdmin: false, roomAdmin: false, roomMember: false, outsider: false },
  'support.open': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: true, outsider: true },
  'archive.read': { owner: true, workspaceAdmin: true, roomAdmin: false, roomMember: false, outsider: false },
  'todo.create': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: false, outsider: false },
  'todo.respond': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: true, outsider: false },
  'todo.review_any': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: false, outsider: false },
  'message.delete_any': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: false, outsider: false },
  'blocked_word.manage': { owner: true, workspaceAdmin: false, roomAdmin: false, roomMember: false, outsider: false },
  'file.upload': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: true, outsider: true },
  'message.delete_own': { owner: true, workspaceAdmin: true, roomAdmin: true, roomMember: true, outsider: true },
  'room.leave': { owner: false, workspaceAdmin: false, roomAdmin: true, roomMember: true, outsider: false },
}

describe('can', () => {
  describe.each(Object.entries(EXPECTED))('%s', (action, expected) => {
    const target = targetFor(action as Action)

    it.each([
      ['owner', OWNER, expected.owner],
      ['workspace admin', WORKSPACE_ADMIN, expected.workspaceAdmin],
      ['room admin', ROOM_ADMIN, expected.roomAdmin],
      ['room member', ROOM_MEMBER, expected.roomMember],
      ['workspace member outside the room', WORKSPACE_MEMBER_OUTSIDE_ROOM, expected.outsider],
    ])('should answer %s with %s', (_name, actor, answer) => {
      expect(can(actor, action as Action, target, { now: NOW })).toBe(answer)
    })
  })

  it('should refuse an action whose target is the wrong type', () => {
    expect(can(OWNER, 'room.edit', WORKSPACE, { now: NOW })).toBe(false)
  })

  it('should refuse someone who is not in the organisation', () => {
    expect(can(buildActor({ organisation: null }), 'room.leave', ROOM, { now: NOW })).toBe(false)
  })

  it('should refuse someone who is not in the workspace', () => {
    expect(can(buildActor({ workspace: null, room: {} }), 'room.leave', ROOM, { now: NOW })).toBe(false)
  })

  it('should refuse a suspended member, even an owner', () => {
    const actor = buildActor({
      organisation: { role: OrganisationRole.owner, status: MemberStatus.suspended },
      workspace: { actions: new Set(BUILT_IN_ROLE_ACTIONS[BuiltInRole.admin]) },
    })

    expect(can(actor, 'organisation.edit', ORGANISATION, { now: NOW })).toBe(false)
    expect(can(actor, 'room.edit', ROOM, { now: NOW })).toBe(false)
  })

  it('should refuse messaging the admins in a workspace that turned it off', () => {
    expect(can(buildActor({ workspace: {} }), 'support.open', WORKSPACE, { now: NOW })).toBe(true)
    expect(can(buildActor({ workspace: { supportEnabled: false } }), 'support.open', WORKSPACE, { now: NOW })).toBe(
      false,
    )
  })

  it('should refuse a guest after their end date', () => {
    const actor = buildActor({ workspace: { expiresAt: new Date(NOW.getTime() - 1) }, room: {} })

    expect(can(actor, 'room.leave', ROOM, { now: NOW })).toBe(false)
  })

  it('should allow a guest before their end date', () => {
    const actor = buildActor({ workspace: { expiresAt: new Date(NOW.getTime() + ONE_DAY_MS) }, room: {} })

    expect(can(actor, 'room.leave', ROOM, { now: NOW })).toBe(true)
  })

  it('should refuse a room whose membership belongs to another workspace', () => {
    const actor = buildActor({ room: { workspaceId: 'workspace-2', role: RoomRole.admin } })

    expect(can(actor, 'room.edit', ROOM, { now: NOW })).toBe(false)
  })

  it('should refuse a workspace that belongs to another organisation', () => {
    const actor = buildActor({
      workspace: { organisationId: 'organisation-2', actions: new Set(BUILT_IN_ROLE_ACTIONS[BuiltInRole.admin]) },
    })

    expect(can(actor, 'room.create', WORKSPACE, { now: NOW })).toBe(false)
  })

  describe('a read-only organisation', () => {
    const readOnlyAt = new Date(NOW.getTime() - ONE_DAY_MS)
    const actor = buildActor({
      organisation: { readOnlyAt },
      workspace: { actions: new Set(BUILT_IN_ROLE_ACTIONS[BuiltInRole.admin]) },
    })

    it('should refuse a write over HTTP at once', () => {
      expect(can(actor, 'room.create', WORKSPACE, { now: NOW, via: 'http' })).toBe(false)
    })

    it('should allow a write uploaded within seven days, since it may have been written offline', () => {
      expect(can(actor, 'room.create', WORKSPACE, { now: NOW, via: 'upload' })).toBe(true)
    })

    it('should refuse a write uploaded after seven days', () => {
      const later = new Date(readOnlyAt.getTime() + 7 * ONE_DAY_MS)

      expect(can(actor, 'room.create', WORKSPACE, { now: later, via: 'upload' })).toBe(false)
    })

    it('should still send a scheduled message, whenever it falls due', () => {
      const later = new Date(readOnlyAt.getTime() + 30 * ONE_DAY_MS)

      expect(can(actor, 'message.post', ROOM, { now: later, via: 'scheduled' })).toBe(true)
    })

    it('should still allow reading', () => {
      expect(can(actor, 'member.list', WORKSPACE, { now: NOW, via: 'http' })).toBe(true)
    })
  })

  describe('the manager', () => {
    const manager = (room: Partial<ActorRoom> | null) =>
      buildActor({
        workspace: { actions: new Set(BUILT_IN_ROLE_ACTIONS[BuiltInRole.manager]), reach: RoleReach.sharedRooms },
        room,
      })

    it('should run a room they are in as its admins do, whatever their role in it', () => {
      for (const action of ['room.add_member', 'room.set_admin', 'message.delete_any', 'todo.review_any'] as const) {
        expect(can(manager({}), action, ROOM, { now: NOW })).toBe(true)
      }
    })

    it('should not read a room they are not in, nor delete one they are', () => {
      expect(can(manager(null), 'room.read', ROOM, { now: NOW })).toBe(false)
      expect(can(manager({}), 'room.delete', ROOM, { now: NOW })).toBe(false)
    })

    it('should list people, make rooms and read the archive, and nothing else an admin does', () => {
      const allowed = ['member.list', 'room.create', 'archive.read', 'support.open']
      for (const action of BUILT_IN_ROLE_ACTIONS[BuiltInRole.admin].filter(
        (each) => ACTION_TARGETS[each] === 'workspace',
      )) {
        expect(can(manager(null), action, WORKSPACE, { now: NOW })).toBe(allowed.includes(action))
      }
    })
  })
})
