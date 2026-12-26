import { describe, expect, it } from 'vitest'

import actionsOf from '../../src/permissions/actionsOf.ts'
import { getOrganisationRolesAllowing, getRoomRolesAllowing } from '../../src/permissions/getRolesAllowing.ts'
import { OrganisationRole, RoomRole } from '../../src/roles.ts'

describe('getRolesAllowing', () => {
  it('should list the organisation roles that manage owners', () => {
    expect(getOrganisationRolesAllowing('organisation.manage_owners')).toEqual([OrganisationRole.owner])
  })

  it('should list every room role that may leave', () => {
    expect(getRoomRolesAllowing('room.leave')).toEqual([RoomRole.admin, RoomRole.member])
  })

  it('should list no role for an action at another level', () => {
    expect(getRoomRolesAllowing('workspace.create')).toEqual([])
  })
})

describe('actionsOf', () => {
  it('should leave out names it does not know, so a newer role never grants an older app a misread action', () => {
    expect([...actionsOf(['room.create', 'room.teleport', 'member.list'])]).toEqual(['room.create', 'member.list'])
  })
})
