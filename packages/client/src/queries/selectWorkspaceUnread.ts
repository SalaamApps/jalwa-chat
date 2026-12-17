import { type Kysely, type NotNull, sql } from 'kysely'

import type { Database } from '../schema.ts'
import { countUnread, hasUnreadMention } from './unread.ts'

/**
 * The person's rooms with something unread, or a voice note answering them still unplayed, in every workspace, for the
 * workspace switcher: whether the room counts as unread, whether something in it mentions them, and until when the room
 * is muted. Hidden rooms are left out. Mutes are checked against the clock by
 * `workspaceUnreadOf`, so one running out shows without waiting for the rows to change.
 */
const selectWorkspaceUnread = (db: Kysely<Database>, { userId }: { userId: string }) => {
  const roomId = sql.ref('user_room.room_id')
  const isUnread = sql<number>`(coalesce(room_preference.marked_unread, 0) = 1 OR ${countUnread(roomId, userId)} > 0)`
  return db
    .selectFrom('user_room')
    .leftJoin('room_preference', 'room_preference.room_id', 'user_room.room_id')
    .where(sql<boolean>`coalesce(room_preference.hidden, 0) = 0`)
    .where(sql<boolean>`(${isUnread} OR ${hasUnreadMention(roomId, userId)})`)
    .select([
      'user_room.room_id',
      'user_room.workspace_id',
      'room_preference.muted_until',
      isUnread.as('is_unread'),
      hasUnreadMention(roomId, userId).as('mentioned'),
    ])
    .$narrowType<{ workspace_id: NotNull; room_id: NotNull }>()
}

export default selectWorkspaceUnread
