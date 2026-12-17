import { AttachmentKind } from '@jalwa/shared/messages'
import { NotificationLevel } from '@jalwa/shared/preferences'
import { describe, expect, it } from 'vitest'

import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { DigestFrequency, RoomSort } from '@jalwa/shared/preferences'
import { TodoReviewVerdict } from '@jalwa/shared/todos'

import castVote from '../src/writes/castVote.ts'
import closeTask from '../src/writes/closeTask.ts'
import acknowledgeMessage from '../src/writes/acknowledgeMessage.ts'
import markRead from '../src/writes/markRead.ts'
import reviewTask from '../src/writes/reviewTask.ts'
import postMessage from '../src/writes/postMessage.ts'
import saveDraft from '../src/writes/saveDraft.ts'
import scheduleMessage from '../src/writes/scheduleMessage.ts'
import updateScheduledMessage from '../src/writes/updateScheduledMessage.ts'
import saveMessage from '../src/writes/saveMessage.ts'
import setHidden from '../src/writes/setHidden.ts'
import setPinned from '../src/writes/setPinned.ts'
import setReaction from '../src/writes/setReaction.ts'
import setReminder from '../src/writes/setReminder.ts'
import setSavedMessageDone from '../src/writes/setSavedMessageDone.ts'
import setTaskDone from '../src/writes/setTaskDone.ts'
import setTaskDue from '../src/writes/setTaskDue.ts'
import unsaveMessage from '../src/writes/unsaveMessage.ts'
import updatePreferences from '../src/writes/updatePreferences.ts'
import updateRoomPreference from '../src/writes/updateRoomPreference.ts'
import selectDraft from '../src/queries/selectDraft.ts'
import createTestDatabase from './createTestDatabase.ts'

const ROOM = { roomId: 'science', workspaceId: 'north' }

describe('postMessage', () => {
  it('should write the message with its files, poll and task, all pointing at it', async () => {
    const { db } = createTestDatabase()

    const messageId = await postMessage(db, {
      ...ROOM,
      userId: 'tara',
      content: 'Read these',
      attachments: [
        { storedFileId: 'a', kind: AttachmentKind.image, name: 'a.png', contentType: 'image/png', sizeBytes: 1 },
        { storedFileId: 'b', kind: AttachmentKind.file, name: 'b.pdf', contentType: 'application/pdf', sizeBytes: 2 },
      ],
      poll: { question: 'Which day?', options: ['Monday', 'Tuesday'], allowsMultiple: false, closesAt: null },
      task: { chosenUserIds: [], dueAt: null, needsHandIn: true },
    })

    const message = await db.selectFrom('message').selectAll().executeTakeFirstOrThrow()
    expect(message).toMatchObject({ id: messageId, room_id: 'science', author_user_id: 'tara', seq: null })
    const attachments = await db.selectFrom('attachment').selectAll().orderBy('position').execute()
    expect(attachments.map((row) => [row.message_id, row.position, row.stored_file_id])).toEqual([
      [messageId, 0, 'a'],
      [messageId, 1, 'b'],
    ])
    const poll = await db.selectFrom('poll').selectAll().executeTakeFirstOrThrow()
    expect(JSON.parse(poll.options ?? '')).toEqual([
      { id: '1', text: 'Monday' },
      { id: '2', text: 'Tuesday' },
    ])
    // No one chosen asks the whole room
    expect(await db.selectFrom('todo').select(['message_id', 'chosen_user_ids', 'needs_hand_in']).execute()).toEqual([
      { message_id: messageId, chosen_user_ids: null, needs_hand_in: 1 },
    ])
  })

  it('should hand in a task with work sent in its private thread, by the person or the account that looks after them', async () => {
    const { db, insert } = createTestDatabase()
    const thread = { ...ROOM, content: 'My work', threadId: 'task-message' }
    insert('todo', {
      id: 'task',
      message_id: 'task-message',
      ...{ room_id: 'science', workspace_id: 'north' },
      sender_user_id: 'tara',
      needs_hand_in: 1,
    })
    insert('workspace_member', { user_id: 'ali', workspace_id: 'north', linked_to_user_id: 'priya' })
    const responses = () =>
      db
        .selectFrom('todo_response')
        .select(['id', 'thread_user_id', 'responded_by_user_id'])
        .orderBy('thread_user_id')
        .execute()

    // The teacher answering in Sam's thread, or someone not looking after Ali, hands in nothing
    await postMessage(db, { ...thread, userId: 'tara', threadUserId: 'sam' })
    await postMessage(db, { ...thread, userId: 'gina', threadUserId: 'ali' })
    expect(await responses()).toEqual([])

    await postMessage(db, { ...thread, userId: 'sam', threadUserId: 'sam' })
    await postMessage(db, { ...thread, userId: 'priya', threadUserId: 'ali' })
    expect(await responses()).toEqual([
      { id: makeKeyedId('todo_response', 'task', 'ali'), thread_user_id: 'ali', responded_by_user_id: 'priya' },
      { id: makeKeyedId('todo_response', 'task', 'sam'), thread_user_id: 'sam', responded_by_user_id: 'sam' },
    ])
  })

  it('should leave a hand-in approved, hand in again one sent back, and hand in nothing once the task is closed', async () => {
    const { db, insert } = createTestDatabase()
    const todo = { id: 'task', room_id: 'science', workspace_id: 'north', sender_user_id: 'tara' }
    insert('todo', { ...todo, message_id: 'task-message', needs_hand_in: 1 })
    const sam = { ...ROOM, content: 'More work', threadId: 'task-message', userId: 'sam', threadUserId: 'sam' }
    const submittedAt = async () =>
      (await db.selectFrom('todo_response').select('submitted_at').executeTakeFirstOrThrow()).submitted_at

    await postMessage(db, sam)
    await reviewTask(db, { todo, personId: 'sam', userId: 'tara', verdict: TodoReviewVerdict.approved })
    const approvedAt = await submittedAt()
    await postMessage(db, sam)
    expect(await submittedAt()).toBe(approvedAt)

    await reviewTask(db, { todo, personId: 'sam', userId: 'tara', verdict: TodoReviewVerdict.returned })
    await new Promise((resolve) => setTimeout(resolve, 2))
    await postMessage(db, sam)
    expect(await submittedAt()).not.toBe(approvedAt)

    await setTaskDone(db, { todo, personId: 'sam', userId: 'sam', isDone: false })
    await closeTask(db, 'task')
    await postMessage(db, sam)
    expect(await db.selectFrom('todo_response').select('id').execute()).toEqual([])
  })
})

describe('setReaction, castVote and saveMessage', () => {
  it('should keep one row a person, replacing it, and take it away', async () => {
    const { db } = createTestDatabase()
    const reaction = { ...ROOM, messageId: 'hello', userId: 'sam' }

    await setReaction(db, { ...reaction, emoji: '👍' })
    await setReaction(db, { ...reaction, emoji: '🎉' })
    expect(await db.selectFrom('message_reaction').select('emoji').execute()).toEqual([{ emoji: '🎉' }])
    await setReaction(db, { ...reaction, emoji: null })
    expect(await db.selectFrom('message_reaction').select('emoji').execute()).toEqual([])

    await castVote(db, { ...ROOM, pollId: 'poll', userId: 'sam', optionIds: ['1', '2'] })
    await castVote(db, { ...ROOM, pollId: 'poll', userId: 'sam', optionIds: ['2'] })
    expect(await db.selectFrom('poll_vote').select('option_ids').execute()).toEqual([{ option_ids: '["2"]' }])
    await castVote(db, { ...ROOM, pollId: 'poll', userId: 'sam', optionIds: [] })
    expect(await db.selectFrom('poll_vote').select('id').execute()).toEqual([])

    await saveMessage(db, { messageId: 'hello', roomId: 'science', userId: 'sam', remindAt: null })
    await saveMessage(db, { messageId: 'hello', roomId: 'science', userId: 'sam', remindAt: '2026-11-25T09:00:00Z' })
    expect(await db.selectFrom('saved_message').select('remind_at').execute()).toEqual([
      { remind_at: '2026-11-25T09:00:00Z' },
    ])
  })

  it('should put an unsaved message back where it was when unsaving is undone', async () => {
    const { db } = createTestDatabase()
    const saved = { messageId: 'hello', roomId: 'science', userId: 'sam', remindAt: null }
    await saveMessage(db, { ...saved, savedAt: '2026-11-20T09:00:00Z' })

    await unsaveMessage(db, { messageId: 'hello', userId: 'sam' })
    await saveMessage(db, { ...saved, savedAt: '2026-11-20T09:00:00Z' })

    expect(await db.selectFrom('saved_message').select('saved_at').execute()).toEqual([
      { saved_at: '2026-11-20T09:00:00Z' },
    ])
  })
})

describe('markRead', () => {
  it('should move the cursor forward only, so a late write of an older seq cannot unread messages', async () => {
    const { db } = createTestDatabase()
    const cursor = { userId: 'sam', roomId: 'science', threadId: null }

    await markRead(db, { ...cursor, seq: 5 })
    await markRead(db, { ...cursor, seq: 3 })

    expect(await db.selectFrom('read_cursor').select(['read_seq', 'received_seq']).execute()).toEqual([
      { read_seq: 5, received_seq: 5 },
    ])
  })
})

describe('acknowledgeMessage', () => {
  it('should acknowledge a message once, keeping the first time', async () => {
    const { db } = createTestDatabase()
    const acknowledgement = { messageId: 'trip', roomId: 'science', workspaceId: 'school', userId: 'sam' }

    await acknowledgeMessage(db, acknowledgement)
    const [first] = await db.selectFrom('message_acknowledgement').select('acknowledged_at').execute()
    await acknowledgeMessage(db, acknowledgement)

    expect(await db.selectFrom('message_acknowledgement').select('acknowledged_at').execute()).toEqual([first])
  })
})

describe('updateRoomPreference', () => {
  it('should change only what the payload names', async () => {
    const { db } = createTestDatabase()
    const room = { userId: 'sam', roomId: 'science' }

    await updateRoomPreference(db, room, { isPinned: true, notificationLevel: NotificationLevel.mentions })
    await updateRoomPreference(db, room, { isMarkedUnread: true })
    await updateRoomPreference(db, room, { notificationLevel: null })

    expect(
      await db.selectFrom('room_preference').select(['pinned', 'marked_unread', 'notification_level']).execute(),
    ).toEqual([{ pinned: 1, marked_unread: 1, notification_level: null }])
  })
})

describe('setTaskDone, reviewTask, setTaskDue and closeTask', () => {
  it('should mark a task done for someone the actor looks after, review it, and take back an answer the backend wrote', async () => {
    const { db, insert } = createTestDatabase()
    const todo = { id: 'task', room_id: 'science', workspace_id: 'north', sender_user_id: 'tara' }
    insert('todo', { id: 'task' })
    // An answer from another device, under the same keyed id
    insert('todo_response', { id: makeKeyedId('todo_response', 'task', 'sam'), todo_id: 'task', thread_user_id: 'sam' })

    await setTaskDone(db, { todo, personId: 'ali', userId: 'priya', isDone: true })
    await reviewTask(db, { todo, personId: 'ali', userId: 'tara', verdict: TodoReviewVerdict.returned })
    await setTaskDone(db, { todo, personId: 'sam', userId: 'sam', isDone: false })
    await setTaskDue(db, 'task', '2026-11-25T09:00:00.000Z')
    await closeTask(db, 'task')

    expect(
      await db.selectFrom('todo_response').select(['id', 'thread_user_id', 'responded_by_user_id']).execute(),
    ).toEqual([
      { id: makeKeyedId('todo_response', 'task', 'ali'), thread_user_id: 'ali', responded_by_user_id: 'priya' },
    ])
    expect(await db.selectFrom('todo_review').select(['thread_user_id', 'verdict']).execute()).toEqual([
      { thread_user_id: 'ali', verdict: TodoReviewVerdict.returned },
    ])
    const task = await db.selectFrom('todo').select(['due_at', 'closed_at']).executeTakeFirstOrThrow()
    expect(task.due_at).toBe('2026-11-25T09:00:00.000Z')
    expect(task.closed_at).not.toBeNull()
  })
})

describe('setSavedMessageDone, setReminder, unsaveMessage, setPinned and setHidden', () => {
  it('should set each to the state asked for, and undo it', async () => {
    const { db } = createTestDatabase()
    const message = { messageId: 'hello', roomId: 'science', workspaceId: 'north', userId: 'sam' }
    await saveMessage(db, { ...message, remindAt: '2026-11-25T09:00:00.000Z' })
    const savedId = makeKeyedId('saved_message', 'sam', 'hello')
    const completedAt = async () =>
      (await db.selectFrom('saved_message').select('completed_at').executeTakeFirstOrThrow()).completed_at

    await setSavedMessageDone(db, savedId, true)
    expect(await completedAt()).not.toBeNull()
    await setSavedMessageDone(db, savedId, false)
    expect(await completedAt()).toBeNull()
    // A snooze moves the reminder and undoes done
    await setSavedMessageDone(db, savedId, true)
    await setReminder(db, savedId, '2026-11-26T09:00:00.000Z')
    expect(await db.selectFrom('saved_message').select(['remind_at', 'completed_at']).executeTakeFirst()).toEqual({
      remind_at: '2026-11-26T09:00:00.000Z',
      completed_at: null,
    })
    await unsaveMessage(db, message)
    expect(await db.selectFrom('saved_message').select('id').execute()).toEqual([])

    await setPinned(db, { ...message, isPinned: true })
    expect(await db.selectFrom('message_pin').select(['message_id', 'pinned_by_user_id']).execute()).toEqual([
      { message_id: 'hello', pinned_by_user_id: 'sam' },
    ])
    await setPinned(db, { ...message, isPinned: false })
    expect(await db.selectFrom('message_pin').select('id').execute()).toEqual([])

    await setHidden(db, { userId: 'sam', hiddenUserId: 'gina', isHidden: true })
    expect(await db.selectFrom('hidden_person').select('hidden_user_id').execute()).toEqual([
      { hidden_user_id: 'gina' },
    ])
    await setHidden(db, { userId: 'sam', hiddenUserId: 'gina', isHidden: false })
    expect(await db.selectFrom('hidden_person').select('id').execute()).toEqual([])
  })
})

describe('updatePreferences', () => {
  it('should store lists as JSON, empty ones as null so the defaults apply, and change only what it is given', async () => {
    const { db } = createTestDatabase()
    const preferences = {
      defaultNotificationLevel: NotificationLevel.mentions,
      digest: DigestFrequency.daily,
      quietHoursStart: '21:00',
      quietHoursEnd: '07:00',
      language: null,
    }

    await updatePreferences(db, 'sam', { ...preferences, quickReactions: ['👍', '🙏'], groupingGroupIds: ['years'] })
    await updatePreferences(db, 'sam', { ...preferences, quickReactions: [], groupingGroupIds: ['clubs'] })

    expect(
      await db
        .selectFrom('user_preference')
        .select(['id', 'default_notification_level', 'quick_reactions', 'grouping_group_ids'])
        .execute(),
    ).toEqual([
      {
        id: makeKeyedId('user_preference', 'sam'),
        default_notification_level: NotificationLevel.mentions,
        quick_reactions: null,
        grouping_group_ids: '["clubs"]',
      },
    ])

    // A change of one field keeps the rest, read in the same transaction
    await updatePreferences(db, 'sam', { digest: DigestFrequency.off, roomSort: RoomSort.name })
    await updatePreferences(db, 'sam', { quietHoursStart: null })
    expect(
      await db
        .selectFrom('user_preference')
        .select([
          'default_notification_level',
          'digest',
          'quiet_hours_start',
          'quiet_hours_end',
          'grouping_group_ids',
          'room_sort',
          'task_sort',
        ])
        .executeTakeFirst(),
    ).toEqual({
      default_notification_level: NotificationLevel.mentions,
      digest: DigestFrequency.off,
      quiet_hours_start: null,
      quiet_hours_end: '07:00',
      grouping_group_ids: '["clubs"]',
      room_sort: RoomSort.name,
      task_sort: null,
    })
  })
})

describe('keyed ids', () => {
  // The backend makes each id again from these parts, in this order, and refuses a row whose id does not match
  it('should give each keyed row the id the backend expects', async () => {
    const { db } = createTestDatabase()
    const message = { messageId: 'hello', roomId: 'science', workspaceId: 'north', userId: 'sam' }
    const todo = { id: 'task', room_id: 'science', workspace_id: 'north', sender_user_id: 'tara' }

    await setReaction(db, { ...message, emoji: '👍' })
    await setPinned(db, { ...message, isPinned: true })
    await setHidden(db, { userId: 'sam', hiddenUserId: 'gina', isHidden: true })
    await saveMessage(db, { ...message, remindAt: null })
    await castVote(db, { ...message, pollId: 'poll', optionIds: ['1'] })
    await setTaskDone(db, { todo, personId: 'ali', userId: 'priya', isDone: true })
    await reviewTask(db, { todo, personId: 'ali', userId: 'tara', verdict: TodoReviewVerdict.approved })
    await markRead(db, { userId: 'sam', roomId: 'science', threadId: null, seq: 1 })
    await updateRoomPreference(db, { userId: 'sam', roomId: 'science' }, { isPinned: true })

    const idOf = async (
      table:
        | 'message_reaction'
        | 'message_pin'
        | 'hidden_person'
        | 'saved_message'
        | 'poll_vote'
        | 'todo_response'
        | 'todo_review'
        | 'read_cursor'
        | 'room_preference',
    ) => (await db.selectFrom(table).select('id').executeTakeFirstOrThrow()).id
    expect(await idOf('message_reaction')).toBe(makeKeyedId('message_reaction', 'hello', 'sam'))
    expect(await idOf('message_pin')).toBe(makeKeyedId('message_pin', 'hello'))
    expect(await idOf('hidden_person')).toBe(makeKeyedId('hidden_person', 'sam', 'gina'))
    expect(await idOf('saved_message')).toBe(makeKeyedId('saved_message', 'sam', 'hello'))
    expect(await idOf('poll_vote')).toBe(makeKeyedId('poll_vote', 'poll', 'sam'))
    expect(await idOf('todo_response')).toBe(makeKeyedId('todo_response', 'task', 'ali'))
    expect(await idOf('todo_review')).toBe(makeKeyedId('todo_review', 'task', 'ali'))
    expect(await idOf('read_cursor')).toBe(makeKeyedId('read_cursor', 'sam', 'science', 'room'))
    expect(await idOf('room_preference')).toBe(makeKeyedId('room_preference', 'sam', 'science'))
  })
})

describe('saveDraft', () => {
  it("should keep a room's draft, replace it, and delete it once empty", async () => {
    const { db } = createTestDatabase()
    const draft = async () => (await selectDraft(db, { roomId: 'science' }).execute())[0]?.content

    await saveDraft(db, { roomId: 'science', content: 'Bring your' })
    await saveDraft(db, { roomId: 'science', content: 'Bring your goggles' })
    expect(await draft()).toBe('Bring your goggles')

    await saveDraft(db, { roomId: 'science', content: '  ' })
    expect(await draft()).toBeUndefined()
  })

  it('should keep a voice note when the text changes, and delete the draft only once all of it is gone', async () => {
    const { db } = createTestDatabase()
    const draft = async () => (await selectDraft(db, { roomId: 'science' }).execute())[0]

    await saveDraft(db, { roomId: 'science', voice: '{"uri":"file:///note.aac"}' })
    await saveDraft(db, { roomId: 'science', content: 'Listen to this', quote: '{"messageId":"m1"}' })
    expect(await draft()).toEqual({
      room_id: 'science',
      content: 'Listen to this',
      quote: '{"messageId":"m1"}',
      files: null,
      voice: '{"uri":"file:///note.aac"}',
    })

    await saveDraft(db, { roomId: 'science', content: '', quote: null })
    expect((await draft())?.voice).toBe('{"uri":"file:///note.aac"}')

    await saveDraft(db, { roomId: 'science', voice: null })
    expect(await draft()).toBeUndefined()
  })
})

describe('updateScheduledMessage', () => {
  it('should change only what it is given, so a new time keeps text changed elsewhere', async () => {
    const { db } = createTestDatabase()
    await scheduleMessage(db, { ...ROOM, userId: 'me', content: 'Old', sendAt: '2026-12-01T09:00:00.000Z' })
    const [row] = await db.selectFrom('scheduled_message').select('id').execute()
    const id = row?.id ?? ''

    await db.updateTable('scheduled_message').set({ content: 'Changed on the web' }).execute()
    await updateScheduledMessage(db, id, { sendAt: '2026-12-02T09:00:00.000Z' })

    expect(await db.selectFrom('scheduled_message').select(['content', 'send_at']).execute()).toEqual([
      { content: 'Changed on the web', send_at: '2026-12-02T09:00:00.000Z' },
    ])
  })
})
