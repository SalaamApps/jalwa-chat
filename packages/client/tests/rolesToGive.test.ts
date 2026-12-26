import type { Actor } from '@jalwa/shared/permissions/Actor'
import actionsOf from '@jalwa/shared/permissions/actionsOf'
import { BUILT_IN_ROLE_ACTIONS, OWNER_WORKSPACE_ACTIONS } from '@jalwa/shared/permissions/roleActions'
import { MemberStatus, OrganisationRole, RoleReach } from '@jalwa/shared/roles'
import { describe, expect, it } from 'vitest'

import { ROLE_ACTION_GROUPS } from '../src/roleActionGroups.ts'
import { changesPasswordOf, roleDescriptionOf, rolesToGiveOf } from '../src/rolesToGive.ts'
import type { Role, WorkspaceMember } from '../src/workspaceMembers.ts'

const roleOf = (builtIn: 'admin' | 'manager' | 'member', reach: RoleReach): Role => ({
  id: `r-${builtIn}`,
  name: builtIn,
  built_in: builtIn,
  actions: [...BUILT_IN_ROLE_ACTIONS[builtIn]],
  reach,
})
const ADMIN = roleOf('admin', RoleReach.workspace)
const MANAGER = roleOf('manager', RoleReach.sharedRooms)
const STANDARD = roleOf('member', RoleReach.workspace)
const ROLES = [ADMIN, MANAGER, STANDARD]

const actorWith = (actions: readonly string[]): Actor => ({
  userId: 'me',
  organisations: new Map([['o1', { role: OrganisationRole.member, status: MemberStatus.active, readOnlyAt: null }]]),
  workspaces: new Map([
    [
      'w1',
      {
        organisationId: 'o1',
        actions: actionsOf(actions),
        reach: RoleReach.workspace,
        expiresAt: null,
        supportEnabled: true,
      },
    ],
  ]),
  rooms: new Map(),
})

const memberWith = (role: Role, changes: Partial<WorkspaceMember> = {}) =>
  ({
    id: 'mo',
    role_id: role.id,
    role_actions: role.actions,
    role_reach: role.reach,
    managed: false,
    linked_to_user_id: null,
    status: 'active',
    ...changes,
  }) as WorkspaceMember

describe('rolesToGiveOf', () => {
  it('should offer an admin every role, and keep one that reads every room from a linked account', () => {
    const offered = rolesToGiveOf(
      actorWith(BUILT_IN_ROLE_ACTIONS.admin),
      'w1',
      ROLES,
      memberWith(STANDARD, { linked_to_user_id: 'kim' }),
    )

    expect(offered.map(({ role, isCurrent, isDisabled }) => [role.id, isCurrent, isDisabled])).toEqual([
      ['r-admin', false, true],
      ['r-manager', false, false],
      ['r-member', true, false],
    ])
  })

  it('should offer nothing for someone whose role does more than the actor’s', () => {
    expect(rolesToGiveOf(actorWith(['member.set_role', 'support.open']), 'w1', ROLES, memberWith(ADMIN))).toEqual([])
  })
})

describe('changesPasswordOf', () => {
  it('should be true for a managed account given a role that allows more', () => {
    const managed = memberWith(STANDARD, { managed: true })

    expect(changesPasswordOf(managed, MANAGER)).toBe(true)
    expect(changesPasswordOf(memberWith(MANAGER, { managed: true }), STANDARD)).toBe(false)
    // The same actions, reaching everyone rather than the people they share a room with
    expect(changesPasswordOf(memberWith(MANAGER, { managed: true }), { ...MANAGER, reach: RoleReach.workspace })).toBe(
      true,
    )
  })
})

describe('roleDescriptionOf', () => {
  it('should describe a built-in role only while it allows what it starts with', () => {
    expect(roleDescriptionOf(MANAGER)).toBe('Runs the rooms they’re in, and sees only the people in them.')
    expect(roleDescriptionOf({ ...MANAGER, actions: MANAGER.actions.slice(1) })).toBeNull()
    expect(roleDescriptionOf({ ...MANAGER, reach: RoleReach.workspace })).toBeNull()
    expect(roleDescriptionOf({ ...MANAGER, built_in: null })).toBeNull()
  })
})

describe('ROLE_ACTION_GROUPS', () => {
  it('should offer every action a role may hold, once', () => {
    const offered = ROLE_ACTION_GROUPS.flatMap((group) => group.actions.map(({ action }) => action))

    expect(offered.toSorted()).toEqual([...OWNER_WORKSPACE_ACTIONS].toSorted())
  })
})
