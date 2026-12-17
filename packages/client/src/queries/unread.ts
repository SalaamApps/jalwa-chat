import { MENTION_ALL, MENTION_IMPORTANT } from '@jalwa/shared/mentions'
import { type RawBuilder, sql } from 'kysely'

type RoomIdRef = RawBuilder<unknown>

// A room's messages outside threads that are still there, from people the person has not hidden
export const visibleMessagesIn = (roomId: RoomIdRef) => sql`
  message.room_id = ${roomId} AND message.thread_id IS NULL AND message.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM hidden_person WHERE hidden_person.hidden_user_id = message.author_user_id)`

// Of those, the ones someone else wrote after the person's read cursor in the room
const unreadMessagesIn = (roomId: RoomIdRef, userId: string) => sql`
  ${visibleMessagesIn(roomId)} AND message.author_user_id != ${userId}
  AND message.seq > coalesce(
    (SELECT read_seq FROM read_cursor WHERE read_cursor.room_id = ${roomId} AND read_cursor.thread_id IS NULL), 0)`

/**
 * How many messages in a room the person has not read. The device holds only the person's own read cursors and hidden
 * people, so neither needs filtering by person.
 */
export const countUnread = (roomId: RoomIdRef, userId: string) =>
  sql<number>`(SELECT count(*) FROM message WHERE ${unreadMessagesIn(roomId, userId)})`

/**
 * Whether an unread message mentions the person, everyone, or is @important, for the @ badge. A voice note replying to
 * them that they haven't played counts too, even once the room is read, as reading past it isn't hearing it.
 */
export const hasUnreadMention = (roomId: RoomIdRef, userId: string) => sql<number>`(EXISTS (
  SELECT 1 FROM message WHERE ${unreadMessagesIn(roomId, userId)}
  AND (message.content LIKE ${`%<@${userId}>%`} OR message.content LIKE ${`%${MENTION_ALL}%`}
    OR message.content LIKE ${`%${MENTION_IMPORTANT}%`}))
  OR EXISTS (SELECT 1 FROM unheard_voice_note
    JOIN message ON message.id = unheard_voice_note.message_id AND message.deleted_at IS NULL
    WHERE unheard_voice_note.room_id = ${roomId}
    AND NOT EXISTS (SELECT 1 FROM hidden_person WHERE hidden_person.hidden_user_id = message.author_user_id)))`
