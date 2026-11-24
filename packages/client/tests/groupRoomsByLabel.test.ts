import { describe, expect, it } from 'vitest'

import groupRoomsByLabel from '../src/groupRoomsByLabel.ts'

describe('groupRoomsByLabel', () => {
  it('should put a room in each of its labels’ groups, in label order, and the rest ungrouped', () => {
    const rooms = [
      { name: 'Science', label_ids: '["year7","clubs"]' },
      { name: 'Chess', label_ids: '["clubs"]' },
      { name: 'Staff', label_ids: null },
      { name: 'Broken', label_ids: 'not json' },
    ]

    const { groups, ungrouped } = groupRoomsByLabel(rooms, [{ id: 'clubs' }, { id: 'year7' }, { id: 'year8' }])

    expect(groups.map((group) => [group.label.id, group.rooms.map((room) => room.name)])).toEqual([
      ['clubs', ['Science', 'Chess']],
      ['year7', ['Science']],
      ['year8', []],
    ])
    expect(ungrouped.map((room) => room.name)).toEqual(['Staff', 'Broken'])
  })
})
