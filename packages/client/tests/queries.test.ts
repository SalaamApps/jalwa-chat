import { MENTION_ALL } from '@jalwa/shared/mentions'
import { AttachmentKind } from '@jalwa/shared/messages'
import { SavedSort, TaskSort } from '@jalwa/shared/preferences'
import { TodoReviewVerdict } from '@jalwa/shared/todos'
import { describe, expect, it } from 'vitest'

import { isPollClosed, pickPollOption, pollResultsOf } from '../src/pollResults.ts'
import selectMessage from '../src/queries/selectMessage.ts'
import selectPinnedMessages from '../src/queries/selectPinnedMessages.ts'
import selectOpenRoomTasks from '../src/queries/selectOpenRoomTasks.ts'
import selectRoomEvents from '../src/queries/selectRoomEvents.ts'
import selectRoomList from '../src/queries/selectRoomList.ts'
import selectRoomMessages from '../src/queries/selectRoomMessages.ts'
import selectRoomPolls from '../src/queries/selectRoomPolls.ts'
import selectRoomReactions from '../src/queries/selectRoomReactions.ts'
import selectSavedMessages from '../src/queries/selectSavedMessages.ts'
import selectSupportInbox from '../src/queries/selectSupportInbox.ts'
import selectTaggedMessages, { tagsAToZ, tagsSuggestedFrom } from '../src/queries/selectTaggedMessages.ts'
import { selectTasksAsked, selectTasksSent } from '../src/queries/selectTasks.ts'
import selectThreadReplies from '../src/queries/selectThreadReplies.ts'
import selectWaitingReminders from '../src/queries/selectWaitingReminders.ts'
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
        isVoiceNote: last_message_id === voiceNote && last_attachment_kind === AttachmentKind.audio,
      })),
    ).toEqual([
      // A hidden person's and one's own messages do not count, and a deleted one is neither unread nor shown
      { name: 'Science', unread: 2, mentioned: 1, isVoiceNote: true },
      { name: 'Football', unread: 0, mentioned: 0, isVoiceNote: false },
    ])
  })

  it('should flag a room with a voice note replying to the person until they play it, even once it is read', () => {
    const { db, all, room, post, read, insert } = setUp()
    room('Science')
    room('Football')
    const question = post('Science', ME, 'Can you explain question 2?')
    const answer = post('Science', SAM, '', { reply_to_message_id: question })
    read('Science', 2)
    insert('unheard_voice_note', { user_id: ME, message_id: answer, room_id: 'Science' })
    // One whose message was deleted since doesn't count
    const deleted = post('Football', SAM, '', { deleted_at: '2026-11-20T10:00:00.000Z' })
    read('Football', 3)
    insert('unheard_voice_note', { user_id: ME, message_id: deleted, room_id: 'Football' })

    const mentionedOf = () =>
      all(selectRoomList(db, { userId: ME, workspaceId: WORKSPACE })).map(({ name, unread, mentioned }) => ({
        name,
        unread,
        mentioned,
      }))

    expect(mentionedOf()).toEqual([
      { name: 'Science', unread: 0, mentioned: 1 },
      { name: 'Football', unread: 0, mentioned: 0 },
    ])
    insert('hidden_person', { user_id: ME, hidden_user_id: SAM })
    expect(mentionedOf()[0]?.mentioned).toBe(0)
  })

  it('should flag @all but not a mention of someone else, and count a room with no cursor in full', () => {
    const { db, all, room, post, insert } = setUp()
    room('All')
    room('Other')
    post('All', SAM, `${MENTION_ALL} trip tomorrow`)
    post('Other', SAM, 'Hi <@gina>')
    const root = post('Other', SAM, 'Question')
    post('Other', SAM, 'A reply in the thread', { thread_id: root })
    // Still on its way to the backend, so it previews but is not unread
    post('Other', ME, 'Sending', { seq: null })
    insert('draft', { id: 'All', room_id: 'All', content: 'Half written' })

    const rooms = all(selectRoomList(db, { userId: ME, workspaceId: WORKSPACE }))

    expect(
      rooms.map(({ name, unread, mentioned, last_content, newest_seq, draft }) => ({
        name,
        unread,
        mentioned,
        last_content,
        newest_seq,
        draft,
      })),
    ).toEqual([
      { name: 'Other', unread: 2, mentioned: 0, last_content: 'Sending', newest_seq: 3, draft: null },
      {
        name: 'All',
        unread: 1,
        mentioned: 1,
        last_content: `${MENTION_ALL} trip tomorrow`,
        newest_seq: 1,
        draft: 'Half written',
      },
    ])
  })

  it("should count new replies only in threads the person wrote in, after their thread's read cursor", () => {
    const { db, all, room, post, insert } = setUp()
    room('Science')
    const mine = post('Science', ME, 'My question')
    post('Science', SAM, 'Read reply', { thread_id: mine })
    post('Science', SAM, 'New reply', { thread_id: mine })
    post('Science', ME, 'My own reply', { thread_id: mine })
    const theirs = post('Science', SAM, 'Their question')
    post('Science', SAM, 'Reply in a thread I never wrote in', { thread_id: theirs })
    const joined = post('Science', SAM, 'Another question')
    post('Science', ME, 'I answered', { thread_id: joined })
    post('Science', SAM, 'Thanks', { thread_id: joined })
    insert('read_cursor', { room_id: 'Science', thread_id: mine, read_seq: 2 })
    // None of these count: a deleted reply, one from someone hidden, and one in a private task thread
    post('Science', SAM, 'Deleted', { thread_id: mine, deleted_at: '2026-11-20T10:00:00.000Z' })
    post('Science', 'gina', 'From someone hidden', { thread_id: mine })
    insert('hidden_person', { hidden_user_id: 'gina' })
    post('Science', SAM, 'Private', { thread_id: mine, thread_user_id: SAM })

    expect(all(selectRoomList(db, { userId: ME, workspaceId: WORKSPACE }))[0]?.new_thread_replies).toBe(2)
  })

  it('should count the open tasks waiting on the person, and the soonest due', () => {
    const { db, all, room, post, insert } = setUp()
    for (const name of ['Asked', 'Answered', 'Sent back', 'Closed', 'To review', 'Reviewed']) room(name)
    const task = (roomId: string, extra: Record<string, unknown> = {}) => {
      const todo = insert('todo', {
        room_id: roomId,
        message_id: post(roomId, SAM, 'Do it'),
        sender_user_id: SAM,
        ...extra,
      })
      if (extra.sender_user_id !== ME) insert('todo_recipient', { room_id: roomId, todo_id: todo, user_id: ME })
      return todo
    }
    const answer = (roomId: string, todo: string, userId: string, submittedAt = '2026-11-20T09:00:00Z') =>
      insert('todo_response', { room_id: roomId, todo_id: todo, thread_user_id: userId, submitted_at: submittedAt })
    const review = (roomId: string, todo: string, userId: string, verdict: string) =>
      insert('todo_review', {
        room_id: roomId,
        todo_id: todo,
        thread_user_id: userId,
        verdict,
        reviewed_at: '2026-11-20T10:00:00Z',
      })

    task('Asked', { due_at: '2026-11-22T09:00:00Z' })
    task('Asked', { due_at: '2026-11-21T09:00:00Z' })
    task('Asked')
    answer('Answered', task('Answered'), ME)
    const sentBack = task('Sent back')
    answer('Sent back', sentBack, ME)
    review('Sent back', sentBack, ME, 'returned')
    task('Closed', { closed_at: '2026-11-20T10:00:00Z' })
    // Hand-ins the person sent: one waits for their review, the other was approved
    // Due already, but waiting on the person's review, which is never late on their side
    answer(
      'To review',
      task('To review', { sender_user_id: ME, needs_hand_in: 1, due_at: '2026-11-20T09:00:00Z' }),
      SAM,
    )
    const reviewed = task('Reviewed', { sender_user_id: ME, needs_hand_in: 1 })
    answer('Reviewed', reviewed, SAM)
    review('Reviewed', reviewed, SAM, 'approved')

    // Polls asking the person to vote count too, until they vote or it closes
    room('Poll')
    const askingPoll = (extra: Record<string, unknown> = {}) => {
      const poll = insert('poll', { room_id: 'Poll', message_id: post('Poll', SAM, 'Vote'), asks_votes: 1, ...extra })
      insert('poll_recipient', { room_id: 'Poll', poll_id: poll, user_id: ME })
      return poll
    }
    askingPoll({ closes_at: '2099-01-01T09:00:00.000Z' })
    askingPoll({ closes_at: '2020-01-01T09:00:00.000Z' })
    askingPoll({ closed_at: '2026-11-20T10:00:00Z' })
    insert('poll_vote', { room_id: 'Poll', poll_id: askingPoll(), user_id: ME, option_ids: '["a"]' })

    const rooms = all(selectRoomList(db, { userId: ME, workspaceId: WORKSPACE }))

    expect(Object.fromEntries(rooms.map((row) => [row.name, [row.waiting_tasks, row.waiting_task_due_at]]))).toEqual({
      Poll: [1, '2099-01-01T09:00:00.000Z'],
      Asked: [3, '2026-11-21T09:00:00Z'],
      Answered: [0, null],
      'Sent back': [1, null],
      Closed: [0, null],
      'To review': [1, null],
      Reviewed: [0, null],
    })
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
      all(selectTasksAsked(db, { userId: ME, workspaceId: WORKSPACE })).map(
        ({ for_user_id, answered, asked, submitted_at, verdict }) => ({
          for_user_id,
          answered,
          asked,
          submitted_at,
          verdict,
        }),
      ),
    ).toEqual([{ for_user_id: 'ali', answered: 1, asked: 3, submitted_at: '2026-11-20T10:00:00.000Z', verdict: null }])
    // Sam's own row carries the review that sent theirs back
    expect(all(selectTasksAsked(db, { userId: SAM, workspaceId: WORKSPACE }))[0]?.verdict).toBe(
      TodoReviewVerdict.returned,
    )
    expect(all(selectTasksSent(db, { userId: 'tara', workspaceId: WORKSPACE })).map((row) => row.id)).toEqual([todo])
  })

  it('should put open tasks first, then the soonest due, or the newest when asked', () => {
    const { db, all, post, insert } = setUp()
    const task = (text: string, extra: Record<string, unknown>) => {
      const id = insert('todo', {
        message_id: post('Science', 'tara', text),
        room_id: 'Science',
        workspace_id: WORKSPACE,
        sender_user_id: 'tara',
        ...extra,
      })
      insert('todo_recipient', { todo_id: id, user_id: ME })
      return text
    }
    const later = task('Due later', { due_at: '2026-11-25T09:00:00.000Z', created_at: '2026-11-01T09:00:00.000Z' })
    const sooner = task('Due sooner', { due_at: '2026-11-22T09:00:00.000Z', created_at: '2026-11-02T09:00:00.000Z' })
    const undated = task('No date', { created_at: '2026-11-03T09:00:00.000Z' })
    const closed = task('Closed', { closed_at: '2026-11-04T09:00:00.000Z', created_at: '2026-11-04T09:00:00.000Z' })
    const contentOf = (sort: TaskSort) =>
      all(selectTasksAsked(db, { userId: ME, workspaceId: WORKSPACE, sort })).map((row) => row.content)

    expect(contentOf(TaskSort.due)).toEqual([sooner, later, undated, closed])
    expect(contentOf(TaskSort.newest)).toEqual([undated, sooner, later, closed])
  })
})

describe('selectOpenRoomTasks', () => {
  it("should list a room's open tasks, the soonest due first, leaving out closed ones, deleted ones and other rooms'", () => {
    const { db, all, room, post, insert } = setUp()
    room('Science')
    const task = (content: string, extra: Record<string, unknown> = {}, roomId = 'Science', messageExtra = {}) =>
      insert('todo', { room_id: roomId, message_id: post(roomId, SAM, content, messageExtra), ...extra })
    task('No due date')
    task('Due Friday', { due_at: '2026-11-27T09:00:00.000Z', needs_hand_in: 1 })
    task('Due Monday', { due_at: '2026-11-23T09:00:00.000Z' })
    task('Closed', { closed_at: '2026-11-20T09:00:00.000Z' })
    task('Deleted', {}, 'Science', { deleted_at: '2026-11-20T09:00:00.000Z' })
    task('Elsewhere', {}, 'Football')

    expect(all(selectOpenRoomTasks(db, { roomId: 'Science' })).map((row) => [row.content, row.needs_hand_in])).toEqual([
      ['Due Monday', null],
      ['Due Friday', 1],
      ['No due date', null],
    ])
  })
})

describe('selectRoomReactions, selectPinnedMessages and selectSavedMessages', () => {
  it("should give a room's reactions and pins, and the person's saved messages with their room", () => {
    const { db, all, room, post, insert } = setUp()
    room('Science')
    const first = post('Science', SAM, 'First')
    const second = post('Science', SAM, 'Second')
    const elsewhere = post('Football', SAM, 'Elsewhere')
    insert('message_reaction', { room_id: 'Science', message_id: first, user_id: SAM, emoji: '👍', reacted_at: '1' })
    insert('message_reaction', {
      room_id: 'Football',
      message_id: elsewhere,
      user_id: SAM,
      emoji: '🎉',
      reacted_at: '2',
    })
    for (const [messageId, pinnedAt] of [
      [first, '2026-11-20T10:00:00.000Z'],
      [second, '2026-11-20T11:00:00.000Z'],
    ] as const) {
      insert('message_pin', { room_id: 'Science', message_id: messageId, pinned_at: pinnedAt })
    }
    // A pin of a message no longer on the device
    insert('message_pin', { room_id: 'Science', message_id: 'gone', pinned_at: '2026-11-20T12:00:00.000Z' })
    insert('saved_message', { room_id: 'Science', message_id: second, saved_at: '2026-11-20T10:00:00.000Z' })
    insert('saved_message', { room_id: 'Left', message_id: 'gone', saved_at: '2026-11-20T11:00:00.000Z' })
    insert('saved_message', {
      room_id: 'Science',
      message_id: first,
      remind_at: '2026-11-21T09:00:00.000Z',
      completed_at: '2026-11-21T09:00:00.000Z',
      saved_at: '2026-11-20T09:00:00.000Z',
    })
    insert('saved_message', {
      room_id: 'Science',
      message_id: elsewhere,
      remind_at: '2026-11-22T09:00:00.000Z',
      saved_at: '2026-11-20T08:00:00.000Z',
    })

    expect(all(selectRoomReactions(db, { roomId: 'Science' }))).toEqual([
      { message_id: first, user_id: SAM, emoji: '👍' },
    ])
    expect(all(selectPinnedMessages(db, { roomId: 'Science' })).map((row) => row.content)).toEqual(['Second', 'First'])
    expect(
      all(selectSavedMessages(db)).map(({ content, room_name, workspace_id, attachment_count }) => ({
        content,
        room_name,
        workspace_id,
        attachment_count,
      })),
    ).toEqual([
      { content: null, room_name: null, workspace_id: null, attachment_count: 0 },
      { content: 'Second', room_name: 'Science', workspace_id: WORKSPACE, attachment_count: 0 },
      { content: 'First', room_name: 'Science', workspace_id: WORKSPACE, attachment_count: 0 },
      { content: 'Elsewhere', room_name: 'Science', workspace_id: WORKSPACE, attachment_count: 0 },
    ])
    expect(all(selectSavedMessages(db, SavedSort.oldest)).map((row) => row.content)).toEqual([
      'Elsewhere',
      'First',
      'Second',
      null,
    ])
    // Only reminders not done count for the badge
    expect(all(selectWaitingReminders(db)).map((row) => row.remind_at)).toEqual(['2026-11-22T09:00:00.000Z'])
  })
})

describe('selectTaggedMessages and tagsSuggestedFrom', () => {
  it("should suggest the workspace's tags that start with what is typed, the most recently used first, each once", () => {
    const { db, all, room, post, insert } = setUp()
    room('Science')
    post('Science', SAM, 'See #Volcano and #year-7')
    post('Football', SAM, 'Match on #saturday, #volcano trip after')
    post('Science', 'gina', '#volleyball')
    post('Science', SAM, '#volunteers', { deleted_at: '2026-11-21T09:00:00.000Z' })
    post('Science', SAM, '#volga', { workspace_id: 'south' })
    insert('hidden_person', { hidden_user_id: 'gina' })

    const contents = all(selectTaggedMessages(db, { workspaceId: WORKSPACE })).map((row) => row.content)
    const suggest = (tagStart: string) => tagsSuggestedFrom(contents, tagStart)

    expect(suggest('VOL')).toEqual(['volcano'])
    expect(suggest('')).toEqual(['saturday', 'volcano', 'year-7'])
    expect(suggest('x')).toEqual([])
  })

  it('should list tags A to Z, ignoring case, with numbers in number order', () => {
    expect(tagsAToZ(['year10', 'Volcano', 'year9', 'art'])).toEqual(['art', 'Volcano', 'year9', 'year10'])
  })
})

describe('pollResultsOf, isPollClosed and pickPollOption', () => {
  it("should count each option's votes from the poll's own row, give the person's choice, and close a poll past its time", () => {
    const { db, all, insert } = setUp()
    const options = JSON.stringify([
      { id: 'a', text: 'Monday' },
      { id: 'b', text: 'Tuesday' },
    ])
    const poll = insert('poll', {
      room_id: 'Science',
      message_id: 'question',
      question: 'Which day?',
      options,
      allows_multiple: 1,
      closes_at: '2026-11-21T09:00:00.000Z',
    })
    insert('poll_vote', { room_id: 'Science', poll_id: poll, user_id: ME, option_ids: '["a","b"]' })
    insert('poll_vote', { room_id: 'Science', poll_id: poll, user_id: SAM, option_ids: '["a"]' })
    // Bad votes count for nothing
    insert('poll_vote', { room_id: 'Science', poll_id: poll, user_id: 'gina', option_ids: 'not json' })
    insert('poll_vote', { room_id: 'Science', poll_id: poll, user_id: 'ali', option_ids: '"a"' })
    const [row] = all(selectRoomPolls(db, { roomId: 'Science' }))
    if (!row) throw new Error('The poll was not read')

    const results = pollResultsOf(row, ME)
    expect(results.options.map((option) => option.votes)).toEqual([2, 1])
    expect(results.options.map((option) => option.voterIds.toSorted())).toEqual([[ME, SAM].toSorted(), [ME]])
    expect(results.myOptionIds).toEqual(['a', 'b'])
    expect(isPollClosed(row, new Date('2026-11-21T08:00:00.000Z'))).toBe(false)
    expect(isPollClosed(row, new Date('2026-11-21T09:00:00.000Z'))).toBe(true)
  })

  it('should count the votes of those a poll asks, and who it still waits for', () => {
    const { db, all, insert } = setUp()
    const poll = insert('poll', {
      room_id: 'Science',
      message_id: 'question',
      question: 'Which day?',
      options: JSON.stringify([{ id: 'a', text: 'Monday' }]),
      asks_votes: 1,
    })
    for (const userId of [ME, SAM, 'gina']) {
      insert('poll_recipient', { room_id: 'Science', poll_id: poll, user_id: userId })
    }
    insert('poll_vote', { room_id: 'Science', poll_id: poll, user_id: SAM, option_ids: '["a"]' })
    // A vote from someone not asked counts in the poll but not in the asked
    insert('poll_vote', { room_id: 'Science', poll_id: poll, user_id: 'ali', option_ids: '["a"]' })
    const [row] = all(selectRoomPolls(db, { roomId: 'Science' }))
    if (!row) throw new Error('The poll was not read')

    const results = pollResultsOf(row, ME)
    expect(results.askedVotedCount).toBe(1)
    expect(results.waitingUserIds.toSorted()).toEqual([ME, 'gina'].toSorted())
  })

  it('should take back a chosen option, add one where many are allowed, and swap where one is', () => {
    expect(pickPollOption(true, ['a', 'b'], 'a')).toEqual(['b'])
    expect(pickPollOption(true, ['a'], 'b')).toEqual(['a', 'b'])
    expect(pickPollOption(false, ['a'], 'b')).toEqual(['b'])
    expect(pickPollOption(false, ['a'], 'a')).toEqual([])
  })
})
