import { LabelAppliesTo } from '@jalwa/shared/labels'
import { RoomKind } from '@jalwa/shared/rooms'
import { describe, expect, it } from 'vitest'

import countTasksWaiting from '../src/queries/countTasksWaiting.ts'
import selectLabels from '../src/queries/selectLabels.ts'
import selectPeopleNames from '../src/queries/selectPeopleNames.ts'
import selectReadReceipts from '../src/queries/selectReadReceipts.ts'
import selectRoomGrouping from '../src/queries/selectRoomGrouping.ts'
import selectThreadCounts from '../src/queries/selectThreadCounts.ts'
import selectWorkspaceRooms from '../src/queries/selectWorkspaceRooms.ts'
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

    expect((await selectLabels(db, NORTH).execute()).map((row) => row.name)).toEqual(['Year 7', 'Clubs'])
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
    insert('room_receipt', { room_id: 'science', user_id: 'sam', read_seq: 2 })
    insert('room_receipt', { room_id: 'science', user_id: 'gina', read_seq: 4 })
    for (const name of ['Sam', 'Sam Lee']) insert('room_member', { workspace_id: 'north', user_id: 'sam', name })

    expect(await selectReadReceipts(db, { roomId: 'science' }).execute()).toEqual([
      { room_id: 'science', user_id: 'gina', read_seq: 4, newest_seq: 4 },
      { room_id: 'science', user_id: 'sam', read_seq: 2, newest_seq: 4 },
    ])
    expect(await selectThreadCounts(db, { roomId: 'science' }).execute()).toEqual([
      { thread_id: root, thread_user_id: null, replies: 1 },
    ])
    expect(await selectPeopleNames(db, { workspaceId: 'north' }).execute()).toEqual([
      { user_id: 'sam', workspace_id: 'north', name: 'Sam Lee' },
    ])
  })
})
