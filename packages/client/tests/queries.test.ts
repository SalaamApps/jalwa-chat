import { MENTION_ALL } from '@jalwa/shared/mentions'
import { TodoReviewVerdict } from '@jalwa/shared/todos'
import { describe, expect, it } from 'vitest'

import selectMessage from '../src/queries/selectMessage.ts'
import selectRoomEvents from '../src/queries/selectRoomEvents.ts'
import selectRoomList from '../src/queries/selectRoomList.ts'
import selectRoomMessages from '../src/queries/selectRoomMessages.ts'
import selectSupportInbox from '../src/queries/selectSupportInbox.ts'
import { selectTasksAsked, selectTasksSent } from '../src/queries/selectTasks.ts'
import selectThreadReplies from '../src/queries/selectThreadReplies.ts'
import createTestDatabase from './createTestDatabase.ts'

const ME = 'me'
const SAM = 'sam'
const WORKSPACE = 'north'

const setUp = () => {
  const database = createTestDatabase()
  let seq = 0
  const room = (name: string, extra: { kind?: string } = {}) =>
    database.insert('user_room', {
      room_id: name,
      workspace_id: WORKSPACE,
      user_id: ME,
      name,
      kind: extra.kind ?? 'room',
      joined: 1,
    })
  const post = (roomId: string, authorUserId: string, content: string, extra: Record<string, unknown> = {}) => {
    seq += 1
    return database.insert('message', {
      room_id: roomId,
      workspace_id: WORKSPACE,
      author_user_id: authorUserId,
      content,
      seq,
      client_created_at: new Date(Date.UTC(2026, 10, 20, 9, seq)).toISOString(),
      ...extra,
    })
  }
  const read = (roomId: string, readSeq: number) =>
    database.insert('read_cursor', { user_id: ME, room_id: roomId, read_seq: readSeq })
  return { ...database, room, post, read }
}

describe('selectRoomList', () => {
  it('should count what the person has not read, flag a mention, and preview the last message', () => {
    const { db, all, room, post, read, insert } = setUp()
    room('Science')
    room('Football')
    post('Science', SAM, 'Read before')
    read('Science', 1)
    post('Science', ME, 'My own message')
    post('Science', SAM, `Hi <@${ME}>`)
    post('Science', 'gina', 'From someone hidden')
    insert('hidden_person', { user_id: ME, hidden_user_id: 'gina' })
    const voiceNote = post('Science', SAM, '')
    insert('attachment', { message_id: voiceNote, room_id: 'Science', kind: 'audio', position: 0 })
    post('Football', SAM, `${MENTION_ALL} training`, { deleted_at: '2026-11-20T10:00:00.000Z' })

    const rooms = all(selectRoomList(db, { userId: ME, workspaceId: WORKSPACE }))

    expect(
      rooms.map(({ name, unread, mentioned, last_message_id, last_attachment_kind }) => ({
        name,
        unread,
        mentioned,
        isVoiceNote: last_message_id === voiceNote && last_attachment_kind === 'audio',
      })),
    ).toEqual([
      // A hidden person's and one's own messages do not count, and a deleted one is neither unread nor shown
      { name: 'Science', unread: 2, mentioned: 1, isVoiceNote: true },
      { name: 'Football', unread: 0, mentioned: 0, isVoiceNote: false },
    ])
  })

  it('should flag @all but not a mention of someone else, and count a room with no cursor in full', () => {
    const { db, all, room, post } = setUp()
    room('All')
    room('Other')
    post('All', SAM, `${MENTION_ALL} trip tomorrow`)
    post('Other', SAM, 'Hi <@gina>')
    const root = post('Other', SAM, 'Question')
    post('Other', SAM, 'A reply in the thread', { thread_id: root })
    // Still on its way to the backend, so it previews but is not unread
    post('Other', ME, 'Sending', { seq: null })

    const rooms = all(selectRoomList(db, { userId: ME, workspaceId: WORKSPACE }))

    expect(
      rooms.map(({ name, unread, mentioned, last_content, last_seq }) => ({
        name,
        unread,
        mentioned,
        last_content,
        last_seq,
      })),
    ).toEqual([
      { name: 'Other', unread: 2, mentioned: 0, last_content: 'Sending', last_seq: null },
      { name: 'All', unread: 1, mentioned: 1, last_content: `${MENTION_ALL} trip tomorrow`, last_seq: 1 },
    ])
  })

  it('should put pinned rooms first, then the most recent, then rooms with no messages', () => {
    const { db, all, room, post, insert } = setUp()
    room('Quiet')
    room('Older')
    room('Newer')
    room('Pinned')
    post('Pinned', SAM, 'First')
    post('Older', SAM, 'Second')
    post('Newer', SAM, 'Third')
    insert('room_preference', { user_id: ME, room_id: 'Pinned', pinned: 1 })

    expect(all(selectRoomList(db, { userId: ME, workspaceId: WORKSPACE })).map((row) => row.name)).toEqual([
      'Pinned',
      'Newer',
      'Older',
      'Quiet',
    ])
  })
})

describe('selectSupportInbox', () => {
  it('should list waiting conversations first, with what the admin has not read', () => {
    const { db, all, post, insert } = setUp()
    insert('support_conversation', {
      room_id: 'answered',
      workspace_id: WORKSPACE,
      user_id: SAM,
      waiting: 0,
      last_message_at: '2026-11-20T11:00:00.000Z',
    })
    insert('support_conversation', {
      room_id: 'waiting',
      workspace_id: WORKSPACE,
      user_id: 'gina',
      waiting: 1,
      last_message_at: '2026-11-20T10:00:00.000Z',
    })
    post('waiting', 'gina', 'Help, please')

    expect(
      all(selectSupportInbox(db, { userId: ME, workspaceId: WORKSPACE })).map(({ room_id, unread }) => ({
        room_id,
        unread,
      })),
    ).toEqual([
      { room_id: 'waiting', unread: 1 },
      { room_id: 'answered', unread: 0 },
    ])
  })
})

describe('selectRoomMessages and selectThreadReplies', () => {
  it('should give the newest messages oldest first, with ones not yet sent last, and leave thread replies out', () => {
    const { db, all, post } = setUp()
    post('Science', SAM, 'one')
    const root = post('Science', SAM, 'two')
    post('Science', SAM, 'three')
    post('Science', ME, 'sending', { seq: null })
    post('Science', ME, 'a reply', { thread_id: root })

    expect(all(selectRoomMessages(db, { roomId: 'Science', limit: 3 })).map((row) => row.content)).toEqual([
      'two',
      'three',
      'sending',
    ])
  })

  it('should give a private thread only the replies about its person', () => {
    const { db, all, post } = setUp()
    const task = post('Science', 'tara', 'Hand in your diagram')
    post('Science', SAM, 'Mine', { thread_id: task, thread_user_id: SAM })
    post('Science', 'ali', 'Ali’s', { thread_id: task, thread_user_id: 'ali' })
    post('Science', 'tara', 'Well done, Sam', { thread_id: task, thread_user_id: SAM })

    expect(all(selectThreadReplies(db, { threadId: task, threadUserId: SAM })).map((row) => row.content)).toEqual([
      'Mine',
      'Well done, Sam',
    ])
  })
})

describe('selectRoomEvents and selectMessage', () => {
  it("should give a room's events from a seq on, and one message by its id", () => {
    const { db, all, post, insert } = setUp()
    for (const seq of [1, 5]) insert('room_event', { room_id: 'Science', seq, type: 'member_joined', user_id: SAM })
    insert('room_event', { room_id: 'Football', seq: 6, type: 'member_joined', user_id: SAM })
    const message = post('Science', SAM, 'Hello')

    expect(all(selectRoomEvents(db, { roomId: 'Science', fromSeq: 2 })).map((event) => event.seq)).toEqual([5])
    expect(all(selectMessage(db, { messageId: message })).map((row) => row.content)).toEqual(['Hello'])
  })
})

describe('selectTasksAsked and selectTasksSent', () => {
  it('should list tasks for the person and their linked accounts, counting answers not sent back', () => {
    const { db, all, post, insert } = setUp()
    insert('workspace_member', { workspace_id: WORKSPACE, user_id: 'ali', linked_to_user_id: ME })
    const message = post('Science', 'tara', 'Hand in your diagram')
    const todo = insert('todo', {
      message_id: message,
      room_id: 'Science',
      workspace_id: WORKSPACE,
      sender_user_id: 'tara',
      needs_hand_in: 1,
    })
    for (const userId of ['ali', SAM, 'maya']) insert('todo_recipient', { todo_id: todo, user_id: userId })
    const respond = (userId: string) =>
      insert('todo_response', { todo_id: todo, thread_user_id: userId, submitted_at: '2026-11-20T10:00:00.000Z' })
    respond('ali')
    respond(SAM)
    // Someone who has left, so the task no longer asks them
    respond('left')
    insert('todo_review', {
      todo_id: todo,
      thread_user_id: SAM,
      verdict: TodoReviewVerdict.returned,
      reviewed_at: '2026-11-20T11:00:00.000Z',
    })

    expect(
      all(selectTasksAsked(db, { userId: ME, workspaceId: WORKSPACE })).map(({ for_user_id, answered, asked }) => ({
        for_user_id,
        answered,
        asked,
      })),
    ).toEqual([{ for_user_id: 'ali', answered: 1, asked: 3 }])
    expect(all(selectTasksSent(db, { userId: 'tara', workspaceId: WORKSPACE })).map((row) => row.id)).toEqual([todo])
  })
})
