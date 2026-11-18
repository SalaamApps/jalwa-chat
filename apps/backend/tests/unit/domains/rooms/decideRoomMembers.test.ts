import { RoomRole } from '@jalwa/shared/roles'
import { describe, expect, it } from 'vitest'

import decideRoomMembers from '../../../../src/domains/rooms/decideRoomMembers.ts'

const person = (userId: string, overrides: Partial<Parameters<typeof decideRoomMembers>[2][number]> = {}) => ({
  userId,
  eligible: true,
  runsWorkspace: false,
  name: 'Jane',
  title: null,
  labelIds: [],
  ...overrides,
})

const member = (userId: string, overrides: Partial<Parameters<typeof decideRoomMembers>[1][number]> = {}) => ({
  id: `member-${userId}`,
  user_id: userId,
  role: RoomRole.member,
  runs_workspace: false,
  name: 'Jane',
  title: null,
  label_ids: [],
  left_at: null,
  ...overrides,
})

describe('decideRoomMembers', () => {
  it('should add a person who has a source and no row', () => {
    const changes = decideRoomMembers([{ user_id: 'a', role: RoomRole.member }], [], [person('a')])

    expect(changes).toEqual([
      {
        type: 'insert',
        userId: 'a',
        role: RoomRole.member,
        runsWorkspace: false,
        name: 'Jane',
        title: null,
        labelIds: [],
      },
    ])
  })

  it('should change nothing for a member whose row is already right', () => {
    const changes = decideRoomMembers([{ user_id: 'a', role: RoomRole.member }], [member('a')], [person('a')])

    expect(changes).toEqual([])
  })

  it('should make a person an admin if any one source does', () => {
    const changes = decideRoomMembers(
      [
        { user_id: 'a', role: RoomRole.member },
        { user_id: 'a', role: RoomRole.admin },
      ],
      [],
      [person('a')],
    )

    expect(changes).toMatchObject([{ type: 'insert', role: RoomRole.admin }])
  })

  it('should mark a member as left when their last source goes, keeping the row', () => {
    const changes = decideRoomMembers([], [member('a')], [person('a')])

    expect(changes).toEqual([{ type: 'leave', id: 'member-a' }])
  })

  it('should not mark someone as left twice', () => {
    const changes = decideRoomMembers([], [member('a', { left_at: new Date() })], [person('a')])

    expect(changes).toEqual([])
  })

  it('should keep a person out while they cannot be in the workspace, even with a source', () => {
    const changes = decideRoomMembers(
      [{ user_id: 'a', role: RoomRole.member }],
      [member('a')],
      [person('a', { eligible: false })],
    )

    expect(changes).toEqual([{ type: 'leave', id: 'member-a' }])
  })

  it('should reuse the old row of someone who comes back', () => {
    const changes = decideRoomMembers(
      [{ user_id: 'a', role: RoomRole.member }],
      [member('a', { left_at: new Date() })],
      [person('a')],
    )

    expect(changes).toMatchObject([{ type: 'update', id: 'member-a', rejoined: true }])
  })

  it('should update a copied name that changed', () => {
    const changes = decideRoomMembers(
      [{ user_id: 'a', role: RoomRole.member }],
      [member('a')],
      [person('a', { name: 'Janet' })],
    )

    expect(changes).toMatchObject([{ type: 'update', name: 'Janet', rejoined: false }])
  })

  it('should rewrite a member row when the labels beside their name change', () => {
    const changes = decideRoomMembers(
      [{ user_id: 'a', role: RoomRole.member }],
      [member('a', { label_ids: ['teacher'] })],
      [person('a', { labelIds: ['teacher', 'first-aider'] })],
    )

    expect(changes).toMatchObject([{ type: 'update', labelIds: ['teacher', 'first-aider'] }])
  })

  it('should keep the name on a left member row in step', () => {
    const changes = decideRoomMembers([], [member('a', { left_at: new Date(), name: 'Old' })], [person('a')])

    expect(changes).toEqual([{ type: 'copy', id: 'member-a', name: 'Jane', title: null, labelIds: [] }])
  })
})
