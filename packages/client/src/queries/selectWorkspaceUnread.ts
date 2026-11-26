import { type Kysely, type NotNull, sql } from 'kysely'

import type { Database } from '../schema.ts'
import { countUnread, hasUnreadMention } from './unread.ts'

/**
 * The person's rooms with something unread, in every workspace, for the workspace switcher: whether an unread message
 * mentions them, and until when the room is muted. Hidden rooms are left out. Mutes are checked against the clock by
 * `workspaceUnreadOf`, so one running out shows without waiting for the rows to change.
 */
const selectWorkspaceUnread = (db: Kysely<Database>, { userId }: { userId: string }) => {
  const roomId = sql.ref('user_room.room_id')
  return db
    .selectFrom('user_room')
    .leftJoin('room_preference', 'room_preference.room_id', 'user_room.room_id')
    .where(sql<boolean>`coalesce(room_preference.hidden, 0) = 0`)
    .where(sql<boolean>`(coalesce(room_preference.marked_unread, 0) = 1 OR ${countUnread(roomId, userId)} > 0)`)
    .select([
      'user_room.room_id',
      'user_room.workspace_id',
      'room_preference.muted_until',
      hasUnreadMention(roomId, userId).as('mentioned'),
    ])
    .$narrowType<{ workspace_id: NotNull; room_id: NotNull }>()
}

export default selectWorkspaceUnread
