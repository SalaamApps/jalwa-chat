import { describe, expect, it } from 'vitest'

import type { Actor } from '../../src/permissions/Actor.ts'
import canReadPeriod from '../../src/permissions/canReadPeriod.ts'
import { RoomRole } from '../../src/roles.ts'

const buildActor = (periodIds: ReadonlySet<string> | null): Actor => ({
  userId: 'user-1',
  organisations: new Map(),
  workspaces: new Map(),
  rooms: new Map([['room-1', { workspaceId: 'workspace-1', role: RoomRole.member, periodIds }]]),
})

describe('canReadPeriod', () => {
  it('should let someone who reads the room in full read every period', () => {
    expect(canReadPeriod(buildActor(null), 'room-1', 'period-1')).toBe(true)
    expect(canReadPeriod(buildActor(null), 'room-1', null)).toBe(true)
  })

  it('should let someone added from when they joined read only their periods', () => {
    const actor = buildActor(new Set(['period-2']))

    expect(canReadPeriod(actor, 'room-1', 'period-2')).toBe(true)
    expect(canReadPeriod(actor, 'room-1', 'period-1')).toBe(false)
    expect(canReadPeriod(actor, 'room-1', null)).toBe(false)
  })

  it('should leave a room the actor is not in to the room check', () => {
    expect(canReadPeriod(buildActor(new Set(['period-2'])), 'room-2', 'period-1')).toBe(true)
  })
})
