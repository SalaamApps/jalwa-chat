import { RoomSort } from '@jalwa/shared/preferences'
import { RoomKind } from '@jalwa/shared/rooms'
import { describe, expect, it } from 'vitest'

import formatListTime from '../src/formatListTime.ts'
import { isMutedAt, MUTED_FOREVER, mutedText } from '../src/mutes.ts'
import roomListItemsOf from '../src/roomListItemsOf.ts'

const room = (roomId: string, extra: Partial<Parameters<typeof roomListItemsOf>[0][number]> = {}) => ({
  room_id: roomId,
  kind: RoomKind.room,
  name: roomId,
  joined: 1,
  label_ids: null,
  pinned: null,
  hidden: null,
  marked_unread: null,
  unread: 0,
  mentioned: 0,
  ...extra,
})

const OPTIONS = {
  filter: 'all' as const,
  groupLabels: [
    { id: 'year-7', name: 'Year 7' },
    { id: 'year-8', name: 'Year 8' },
  ],
  collapsed: new Set<string>(),
  showHidden: false,
  sort: RoomSort.recent,
}

const ROOMS = [
  room('Science', { pinned: 1, label_ids: '["year-7"]', unread: 2 }),
  room('Parents', { label_ids: '["year-7","year-8"]', unread: 1, mentioned: 1 }),
  room('Trip', { label_ids: '["year-8"]', hidden: 1 }),
  room('Whole school', { marked_unread: 1 }),
  room('Support', { kind: RoomKind.support }),
  room('Chess', { joined: 0 }),
]

const keysOf = (items: { key: string }[]) => items.map((item) => item.key)

describe('roomListItemsOf', () => {
  it('should put rooms in sections, pinned first, with a room in two groups in both, and hidden rooms left out', () => {
    const { items, counts } = roomListItemsOf(ROOMS, OPTIONS)

    expect(keysOf(items)).toEqual([
      'header-pinned',
      'pinned:Science',
      'header-year-7',
      'year-7:Parents',
      'header-year-8',
      'year-8:Parents',
      'header-other',
      'other:Whole school',
      'header-support',
      'support:Support',
      'header-not-joined',
      'not-joined:Chess',
    ])
    expect(counts).toEqual({ unread: 3, mentions: 1, hidden: 1 })
  })

  it('should fold a section to its header, counting its unread rooms', () => {
    const { items } = roomListItemsOf(ROOMS, { ...OPTIONS, collapsed: new Set(['year-7']) })

    expect(items.find((item) => item.key === 'header-year-7')).toMatchObject({ isCollapsed: true, unread: 1 })
    expect(keysOf(items)).not.toContain('year-7:Parents')
  })

  it('should give one flat list for a filter', () => {
    expect(keysOf(roomListItemsOf(ROOMS, { ...OPTIONS, filter: 'unread' }).items)).toEqual([
      'Science',
      'Parents',
      'Whole school',
    ])
    expect(keysOf(roomListItemsOf(ROOMS, { ...OPTIONS, filter: 'mentions' }).items)).toEqual(['Parents'])
    expect(keysOf(roomListItemsOf(ROOMS, { ...OPTIONS, filter: 'label:year-8' }).items)).toEqual(['Parents'])
  })

  it('should order rooms by name in each section, numbers in number order, and pinned rooms still first', () => {
    const rooms = [
      room('year 10', { unread: 1 }),
      room('Zoo trip', { pinned: 1 }),
      room('Year 9'),
      room('art', { unread: 1 }),
    ]

    expect(keysOf(roomListItemsOf(rooms, { ...OPTIONS, sort: RoomSort.name }).items)).toEqual([
      'header-pinned',
      'pinned:Zoo trip',
      'header-other',
      'other:art',
      'other:Year 9',
      'other:year 10',
    ])
    expect(keysOf(roomListItemsOf(rooms, { ...OPTIONS, filter: 'unread', sort: RoomSort.name }).items)).toEqual([
      'art',
      'year 10',
    ])
  })

  it('should call the one section Rooms when nothing is pinned or grouped', () => {
    const { items } = roomListItemsOf([room('Science')], { ...OPTIONS, groupLabels: [] })

    expect(items[0]).toMatchObject({ type: 'header', title: 'Rooms' })
  })
})

describe('formatListTime', () => {
  const NOW = new Date(2026, 10, 25, 9, 30)

  it('should give the time today, then Yesterday, the weekday and the date', () => {
    expect(formatListTime(new Date(2026, 10, 25, 7, 5), NOW)).toBe('07:05')
    expect(formatListTime(new Date(2026, 10, 24, 23, 0), NOW)).toBe('Yesterday')
    expect(formatListTime(new Date(2026, 10, 20, 12, 0), NOW)).toBe('Fri')
    expect(formatListTime(new Date(2026, 10, 2, 12, 0), NOW)).toBe('2 Nov')
    expect(formatListTime(new Date(2025, 11, 31, 12, 0), NOW)).toBe('31 Dec 2025')
  })
})

describe('mutes', () => {
  const NOW = new Date(2026, 10, 25, 9, 30)

  it('should be muted only until the time passes', () => {
    expect(isMutedAt({ muted_until: new Date(2026, 10, 25, 10, 0).toISOString() }, NOW)).toBe(true)
    expect(isMutedAt({ muted_until: new Date(2026, 10, 25, 9, 0).toISOString() }, NOW)).toBe(false)
    expect(isMutedAt({ muted_until: null }, NOW)).toBe(false)
  })

  it('should say how long a mute lasts, however the server writes a mute that lasts until turned back on', () => {
    expect(mutedText(new Date(2026, 10, 25, 17, 30).toISOString(), NOW)).toBe('Muted until 17:30')
    expect(mutedText(new Date(2026, 10, 26, 8, 0).toISOString(), NOW)).toBe('Muted until Thu 08:00')
    expect(mutedText(MUTED_FOREVER, NOW)).toBe('Muted until you turn it back on')
    expect(mutedText('9999-12-31 00:00:00+00', NOW)).toBe('Muted until you turn it back on')
  })
})
