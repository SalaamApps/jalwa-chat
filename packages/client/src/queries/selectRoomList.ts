import type { RoomKind } from '@jalwa/shared/rooms'
import { type Kysely, type NotNull, type RawBuilder, sql } from 'kysely'

import type { Database } from '../schema.ts'
import previewColumnsOf from './previewColumns.ts'
import { countUnread, hasUnreadMention, visibleMessagesIn } from './unread.ts'

type SelectRoomList = { userId: string; workspaceId: string }

// A room's open tasks asking the person that they haven't answered, or that were sent back since. Keep in step with
// taskStateOf
const askedOf = (roomId: RawBuilder<unknown>, userId: string) => sql`todo.room_id = ${roomId}
  AND todo.closed_at IS NULL
  AND EXISTS (SELECT 1 FROM todo_recipient WHERE todo_recipient.todo_id = todo.id AND todo_recipient.user_id = ${userId})
  AND NOT EXISTS (SELECT 1 FROM todo_response AS response
    WHERE response.todo_id = todo.id AND response.thread_user_id = ${userId}
    AND NOT EXISTS (SELECT 1 FROM todo_review AS review
      WHERE review.todo_id = todo.id AND review.thread_user_id = ${userId}
      AND review.verdict = 'returned' AND review.reviewed_at >= response.submitted_at))`

// A room's open polls asking the person to vote that they haven't voted in. One past its closing time leaves the count
// when the list is next read
const pollsAskingOf = (roomId: RawBuilder<unknown>, userId: string) => sql`poll.room_id = ${roomId}
  AND poll.asks_votes = 1
  AND poll.closed_at IS NULL
  AND (poll.closes_at IS NULL OR julianday(poll.closes_at) > julianday('now'))
  AND EXISTS (SELECT 1 FROM poll_recipient WHERE poll_recipient.poll_id = poll.id AND poll_recipient.user_id = ${userId})
  AND NOT EXISTS (SELECT 1 FROM poll_vote WHERE poll_vote.poll_id = poll.id AND poll_vote.user_id = ${userId})`

// A room's open hand-ins the person sent with work waiting for their review
const toReviewBy = (roomId: RawBuilder<unknown>, userId: string) => sql`todo.room_id = ${roomId}
  AND todo.closed_at IS NULL
  AND todo.sender_user_id = ${userId}
  AND todo.needs_hand_in = 1
  AND EXISTS (SELECT 1 FROM todo_response AS response
    WHERE response.todo_id = todo.id
    AND NOT EXISTS (SELECT 1 FROM todo_review AS review
      WHERE review.todo_id = todo.id AND review.thread_user_id = response.thread_user_id
      AND review.reviewed_at >= response.submitted_at))`

/**
 * The person's rooms in a workspace for the room list: the person's own settings for each, what they have not read,
 * whether that mentions them, the tasks waiting on them, the newest seq to mark read up to, and the last message, with its files, poll or task, for
 * its preview. Pinned rooms come first, then the most recent.
 */
const selectRoomList = (db: Kysely<Database>, { userId, workspaceId }: SelectRoomList) => {
  const roomId = sql.ref('user_room.room_id')
  return (
    db
      .selectFrom('user_room')
      .leftJoin('room_preference', 'room_preference.room_id', 'user_room.room_id')
      .leftJoin('draft', 'draft.room_id', 'user_room.room_id')
      .leftJoin('message as last', (join) =>
        join.on((eb) =>
          eb(
            'last.id',
            '=',
            // One still sending, which has no seq yet, else the newest by seq: two lookups the room index answers
            // from its newest end, where one sort by coalesce(seq) would read the room's whole history
            sql<string>`coalesce(
              (SELECT id FROM message WHERE ${visibleMessagesIn(roomId)} AND message.seq IS NULL
                ORDER BY message.client_created_at DESC LIMIT 1),
              (SELECT id FROM message WHERE ${visibleMessagesIn(roomId)} AND message.seq IS NOT NULL
                ORDER BY message.seq DESC LIMIT 1))`,
          ),
        ),
      )
      .select([
        'user_room.room_id',
        'user_room.workspace_id',
        'user_room.kind',
        'user_room.name',
        'user_room.joined',
        'user_room.label_ids',
        'user_room.description',
        'user_room.post_permission',
        'user_room.auto_delete_hours',
        'user_room.delete_at',
        'room_preference.pinned',
        'room_preference.hidden',
        'room_preference.marked_unread',
        'room_preference.muted_until',
        'room_preference.notification_level',
        // What the person started writing here and hasn't sent, shown in place of the last message
        'draft.content as draft',
        'draft.files as draft_files',
        'draft.voice as draft_voice',
        countUnread(roomId, userId).as('unread'),
        // Replies the person hasn't read in threads they wrote in, which the room's own count leaves out
        sql<number>`(SELECT count(*) FROM message AS reply
          WHERE reply.room_id = ${roomId} AND reply.thread_id IS NOT NULL
          AND reply.deleted_at IS NULL AND reply.author_user_id != ${userId}
          -- shortcut: private task threads are left out until the app opens them, with the tasks step
          AND reply.thread_user_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM hidden_person WHERE hidden_person.hidden_user_id = reply.author_user_id)
          -- In a thread the person started or replied in, each looked up by its index from the reply, as finding
          -- those threads first reads the room's whole history
          AND (EXISTS (SELECT 1 FROM message AS root WHERE root.id = reply.thread_id AND root.room_id = ${roomId}
              AND root.author_user_id = ${userId} AND root.thread_id IS NULL)
            OR EXISTS (SELECT 1 FROM message AS mine WHERE mine.thread_id = reply.thread_id
              AND mine.room_id = ${roomId} AND mine.author_user_id = ${userId}))
          AND reply.seq > coalesce((SELECT read_seq FROM read_cursor
            WHERE read_cursor.room_id = ${roomId} AND read_cursor.thread_id = reply.thread_id
              AND read_cursor.thread_user_id IS NULL), 0))`.as('new_thread_replies'),
        hasUnreadMention(roomId, userId).as('mentioned'),
        // For the flag on a room with something to do, red once one is due soon
        sql<number>`(SELECT count(*) FROM todo
          WHERE (${askedOf(roomId, userId)}) OR (${toReviewBy(roomId, userId)}))
          + (SELECT count(*) FROM poll WHERE ${pollsAskingOf(roomId, userId)})`.as('waiting_tasks'),
        // Only what the person was asked to do is due, a poll by its closing time; work to review is never late on
        // their side
        sql<string | null>`(SELECT min(due_at) FROM (
          SELECT todo.due_at FROM todo WHERE ${askedOf(roomId, userId)}
          UNION ALL SELECT poll.closes_at FROM poll WHERE ${pollsAskingOf(roomId, userId)}))`.as('waiting_task_due_at'),
        'last.id as last_message_id',
        'last.author_user_id as last_author_user_id',
        'last.content as last_content',
        // The backend's time, as the list is sorted by
        sql<string | null>`coalesce(last.created_at, last.client_created_at)`.as('last_created_at'),
        // What marking the room read reads up to: the newest message the backend has, as one still on its way has no seq
        // Read from the room index's newest end, as max() reads every row once the hidden people are left out
        sql<number | null>`(SELECT seq FROM message WHERE ${visibleMessagesIn(roomId)} AND message.seq IS NOT NULL
          ORDER BY message.seq DESC LIMIT 1)`.as('newest_seq'),
        ...previewColumnsOf(sql`last.id`, 'last_'),
      ])
      .where('user_room.workspace_id', '=', workspaceId)
      .orderBy(sql`coalesce(room_preference.pinned, 0)`, 'desc')
      // The backend's time, since the author's clock may be wrong, or theirs for a message still sending
      .orderBy(sql`coalesce(last.created_at, last.client_created_at) IS NULL`)
      .orderBy(sql`coalesce(last.created_at, last.client_created_at)`, 'desc')
      .orderBy(sql`user_room.name COLLATE NOCASE`)
      // The backend always sets these on a room list row
      .$narrowType<{ room_id: NotNull; kind: RoomKind; name: NotNull; joined: NotNull }>()
  )
}

export type RoomListRow = Awaited<ReturnType<ReturnType<typeof selectRoomList>['execute']>>[number]

export default selectRoomList
