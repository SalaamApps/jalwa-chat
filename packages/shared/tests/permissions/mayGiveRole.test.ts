import { describe, expect, it } from 'vitest'

import type { Actor } from '../../src/permissions/Actor.ts'
import actionsOf from '../../src/permissions/actionsOf.ts'
import mayGiveRole from '../../src/permissions/mayGiveRole.ts'
import { BUILT_IN_ROLE_ACTIONS, BUILT_IN_ROLE_DEFAULTS } from '../../src/permissions/roleActions.ts'
import { BuiltInRole, MemberStatus, OrganisationRole, RoleReach } from '../../src/roles.ts'

const actorWith = (builtIn: BuiltInRole): Actor => ({
  userId: 'u1',
  organisations: new Map([['o1', { role: OrganisationRole.member, status: MemberStatus.active, readOnlyAt: null }]]),
  workspaces: new Map([
    [
      'w1',
      {
        organisationId: 'o1',
        actions: actionsOf(BUILT_IN_ROLE_ACTIONS[builtIn]),
        reach: BUILT_IN_ROLE_DEFAULTS[builtIn].reach,
        expiresAt: null,
        supportEnabled: true,
      },
    ],
  ]),
  rooms: new Map(),
})

const role = (builtIn: BuiltInRole) => ({
  actions: BUILT_IN_ROLE_ACTIONS[builtIn],
  reach: BUILT_IN_ROLE_DEFAULTS[builtIn].reach,
})

describe('mayGiveRole', () => {
  it('should let an admin give every built-in role', () => {
    for (const builtIn of Object.values(BuiltInRole)) {
      expect(mayGiveRole(actorWith(BuiltInRole.admin), 'w1', role(builtIn))).toBe(true)
    }
  })

  it('should let a manager give only the roles their own holds', () => {
    const manager = actorWith(BuiltInRole.manager)

    expect(mayGiveRole(manager, 'w1', role(BuiltInRole.admin))).toBe(false)
    expect(mayGiveRole(manager, 'w1', role(BuiltInRole.manager))).toBe(true)
    expect(mayGiveRole(manager, 'w1', role(BuiltInRole.member))).toBe(true)
  })

  it('should refuse a role that would see more people than the giver does', () => {
    const manager = actorWith(BuiltInRole.manager)

    expect(mayGiveRole(manager, 'w1', { actions: ['member.list'], reach: RoleReach.workspace })).toBe(false)
    expect(mayGiveRole(manager, 'w1', { actions: ['member.list'], reach: RoleReach.sharedRooms })).toBe(true)
  })

  it('should refuse a workspace the actor is not in', () => {
    expect(mayGiveRole(actorWith(BuiltInRole.admin), 'w2', role(BuiltInRole.member))).toBe(false)
  })
})
