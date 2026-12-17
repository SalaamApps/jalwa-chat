import { LabelAppliesTo } from '@jalwa/shared/labels'
import { RoomKind } from '@jalwa/shared/rooms'
import { describe, expect, it } from 'vitest'

import compareLabels from '../src/compareLabels.ts'
import countTasksWaiting from '../src/queries/countTasksWaiting.ts'
import selectLabels from '../src/queries/selectLabels.ts'
import selectPeopleNames from '../src/queries/selectPeopleNames.ts'
import selectReadReceipts from '../src/queries/selectReadReceipts.ts'
import selectRoomGrouping from '../src/queries/selectRoomGrouping.ts'
import selectThreadCounts from '../src/queries/selectThreadCounts.ts'
import selectWorkspaceRooms from '../src/queries/selectWorkspaceRooms.ts'
import selectWorkspaceUnread from '../src/queries/selectWorkspaceUnread.ts'
import workspaceUnreadOf from '../src/workspaceUnreadOf.ts'
import createTestDatabase from './createTestDatabase.ts'

const ME = 'me'
const NORTH = { organisationId: 'greenfield', workspaceId: 'north' }

describe('countTasksWaiting', () => {
  it('should count open tasks in the workspace asking the person that they have not answered', async () => {
    const { db, insert } = createTestDatabase()
    const task = (workspaceId: string, extra: Record<string, unknown> = {}) => {
      const todo = insert('todo', { workspace_id: workspaceId, ...extra })
      insert('todo_recipient', { todo_id: todo, user_id: ME })
      return todo
    }
    task('north')
    const answered = task('north')
    insert('todo_response', { todo_id: answered, thread_user_id: ME })
    task('north', { closed_at: '2026-11-20T10:00:00.000Z' })
    task('south')

    expect(await countTasksWaiting(db, { userId: ME, workspaceId: 'north' }).execute()).toEqual([
      { count: 1, workspace_id: 'north' },
    ])
  })
})

describe('selectWorkspaceUnread', () => {
  it('should give each room with something unread, leaving out hidden rooms and messages that do not count', async () => {
    const { db, insert } = createTestDatabase()
    const room = (roomId: string, preference: Record<string, unknown> = {}, message: Record<string, unknown> = {}) => {
      insert('user_room', { room_id: roomId, workspace_id: 'north', name: 'Room', kind: RoomKind.room, joined: 1 })
      insert('room_preference', { room_id: roomId, ...preference })
      insert('message', { room_id: roomId, author_user_id: 'someone', seq: 1, content: 'Hello', ...message })
    }
    room('unread')
    room('muted', { muted_until: '2026-11-25T12:00:00.000Z' })
    room('hidden', { hidden: 1 })
    room('read')
    insert('read_cursor', { room_id: 'read', read_seq: 1 })
    room('in-a-thread', {}, { thread_id: 'thread' })
    room('own', {}, { author_user_id: ME })
    room('deleted', {}, { deleted_at: '2026-11-24T10:00:00.000Z' })
    room('from-hidden-person', {}, { author_user_id: 'blocked' })
    insert('hidden_person', { hidden_user_id: 'blocked' })
    room('marked-unread', { marked_unread: 1 }, { author_user_id: ME })
    insert('user_room', { room_id: 'south', workspace_id: 'south', name: 'Room', kind: RoomKind.room, joined: 1 })
    insert('message', { room_id: 'south', author_user_id: 'someone', seq: 1, content: `Hi <@${ME}>` })
    // Read, but a voice note answering the person waits there unplayed
    room('unheard', {}, { id: 'note' })
    insert('read_cursor', { room_id: 'unheard', read_seq: 1 })
    insert('unheard_voice_note', { room_id: 'unheard', message_id: 'note' })

    const rows = await selectWorkspaceUnread(db, { userId: ME })
      .select('user_room.room_id')
      .orderBy('user_room.room_id')
      .execute()

    expect(rows).toEqual([
      { room_id: 'marked-unread', workspace_id: 'north', muted_until: null, is_unread: 1, mentioned: 0 },
      { room_id: 'muted', workspace_id: 'north', muted_until: '2026-11-25T12:00:00.000Z', is_unread: 1, mentioned: 0 },
      { room_id: 'south', workspace_id: 'south', muted_until: null, is_unread: 1, mentioned: 1 },
      { room_id: 'unheard', workspace_id: 'north', muted_until: null, is_unread: 0, mentioned: 1 },
      { room_id: 'unread', workspace_id: 'north', muted_until: null, is_unread: 1, mentioned: 0 },
    ])
  })
})

describe('workspaceUnreadOf', () => {
  it('should sum rooms by workspace, leaving out those still muted, and say when the next mute runs out', () => {
    const room = (workspaceId: string, mutedUntil: string | null = null, mentioned = 0, isUnread = 1) => ({
      room_id: `${workspaceId}-${mutedUntil ?? 'unmuted'}${isUnread ? '' : '-read'}`,
      workspace_id: workspaceId,
      muted_until: mutedUntil,
      is_unread: isUnread,
      mentioned,
    })
    const rooms = [
      room('north'),
      room('north', '2026-11-23T12:00:00.000Z'),
      room('north', '2026-11-26T12:00:00.000Z', 1),
      room('north', '2026-11-25T12:00:00.000Z'),
      room('south', null, 1),
      // Read, with only a voice note answering the person, which marks the @ without counting
      room('east', null, 1, 0),
    ]

    expect(workspaceUnreadOf(rooms, new Date('2026-11-24T12:00:00.000Z'))).toEqual({
      byWorkspace: new Map([
        ['north', { unreadRooms: 2, mentioned: false }],
        ['south', { unreadRooms: 1, mentioned: true }],
        ['east', { unreadRooms: 0, mentioned: true }],
      ]),
      nextMuteEnd: new Date('2026-11-25T12:00:00.000Z'),
      roomIds: ['north-unmuted', 'north-2026-11-23T12:00:00.000Z', 'south-unmuted'],
    })
    expect(workspaceUnreadOf(rooms, new Date('2026-11-27T12:00:00.000Z')).byWorkspace.get('north')).toEqual({
      unreadRooms: 4,
      mentioned: true,
    })
  })
})

describe('selectRoomGrouping', () => {
  it("should take the person's own grouping over the workspace's default", async () => {
    const { db, insert } = createTestDatabase()
    insert('workspace_member', { workspace_id: 'north', user_id: ME, default_grouping: '["years"]' })
    const grouping = () => selectRoomGrouping(db, { userId: ME, workspaceId: 'north' }).execute()

    expect(await grouping()).toEqual([{ workspace_id: 'north', grouping_group_ids: '["years"]' }])
    insert('user_preference', { user_id: ME, grouping_group_ids: '["clubs"]' })
    expect(await grouping()).toEqual([{ workspace_id: 'north', grouping_group_ids: '["clubs"]' }])
  })
})

describe('selectLabels and selectWorkspaceRooms', () => {
  it("should give the workspace's and organisation's labels in order, and rooms by name whatever their case", async () => {
    const { db, insert } = createTestDatabase()
    const label = (name: string, workspaceId: string | null, position: number) =>
      insert('label', {
        organisation_id: 'greenfield',
        workspace_id: workspaceId,
        name,
        position,
        applies_to: LabelAppliesTo.rooms,
      })
    label('Clubs', null, 2)
    label('Year 7', 'north', 1)
    label('South only', 'south', 0)
    const room = (name: string, joined: number, kind = RoomKind.room) =>
      insert('user_room', { room_id: name, workspace_id: 'north', name, joined, kind })
    room('science', 1)
    room('Art', 0)
    room('Support', 1, RoomKind.support)

    expect((await selectLabels(db, NORTH).execute()).sort(compareLabels).map((row) => row.name)).toEqual([
      'Year 7',
      'Clubs',
    ])
    const names = async (options: { kind?: RoomKind; isJoined?: boolean }) =>
      (await selectWorkspaceRooms(db, { workspaceId: 'north', ...options }).execute()).map((row) => row.name)
    expect(await names({ kind: RoomKind.room })).toEqual(['Art', 'science'])
    expect(await names({ isJoined: true })).toEqual(['science', 'Support'])
  })
})

describe('selectReadReceipts, selectThreadCounts and selectPeopleNames', () => {
  it("should compare receipts with the room's newest message, and count each thread's replies", async () => {
    const { db, insert } = createTestDatabase()
    for (const seq of [1, 2, 3]) insert('message', { room_id: 'science', seq })
    const root = insert('message', { room_id: 'science', seq: 4 })
    insert('message', { room_id: 'science', seq: 5, thread_id: root })
    insert('message', { room_id: 'science', seq: 6, thread_id: root, deleted_at: '2026-11-20T10:00:00.000Z' })
    insert('room_receipt', { room_id: 'science', user_id: 'sam', read_seq: 2, received_seq: 3 })
    insert('room_receipt', { room_id: 'science', user_id: 'gina', read_seq: 4, received_seq: 4 })
    for (const name of ['Sam', 'Sam Lee']) insert('room_member', { workspace_id: 'north', user_id: 'sam', name })

    expect(await selectReadReceipts(db, { roomId: 'science' }).execute()).toEqual([
      { room_id: 'science', user_id: 'gina', read_seq: 4, received_seq: 4, newest_seq: 4 },
      { room_id: 'science', user_id: 'sam', read_seq: 2, received_seq: 3, newest_seq: 4 },
    ])
    expect(await selectThreadCounts(db, { roomId: 'science' }).execute()).toEqual([
      { thread_id: root, thread_user_id: null, replies: 1 },
    ])
    expect(await selectPeopleNames(db, { workspaceId: 'north' }).execute()).toEqual([
      { user_id: 'sam', workspace_id: 'north', name: 'Sam Lee' },
    ])
  })
})
