import { AttachmentKind } from '@jalwa/shared/messages'
import { NotificationLevel } from '@jalwa/shared/preferences'
import { describe, expect, it } from 'vitest'

import castVote from '../src/writes/castVote.ts'
import markRead from '../src/writes/markRead.ts'
import postMessage from '../src/writes/postMessage.ts'
import saveMessage from '../src/writes/saveMessage.ts'
import setReaction from '../src/writes/setReaction.ts'
import updateRoomPreference from '../src/writes/updateRoomPreference.ts'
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
