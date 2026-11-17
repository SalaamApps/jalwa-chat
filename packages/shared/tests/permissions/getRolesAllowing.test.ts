import { describe, expect, it } from 'vitest'

import {
  getOrganisationRolesAllowing,
  getRoomRolesAllowing,
  getWorkspaceRolesAllowing,
} from '../../src/permissions/getRolesAllowing.ts'
import { OrganisationRole, RoomRole, WorkspaceRole } from '../../src/roles.ts'

describe('getRolesAllowing', () => {
  it('should list the workspace roles that read every room', () => {
    expect(getWorkspaceRolesAllowing('room.read_all')).toEqual([WorkspaceRole.admin])
  })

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
