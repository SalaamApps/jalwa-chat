import { type Kysely, type NotNull, sql } from 'kysely'

import type { Database } from '../schema.ts'
import { countUnread, hasUnreadMention } from './unread.ts'

/**
 * For each of the person's workspaces, how many rooms have something unread, and whether any unread message mentions
 * them, for the workspace switcher. Muted and hidden rooms don't count, as their counts are grey on the room list.
 * `now` decides which mutes have run out.
 */
const selectWorkspaceUnread = (db: Kysely<Database>, { userId, now }: { userId: string; now: string }) => {
  const roomId = sql.ref('user_room.room_id')
  const isQuiet = sql`coalesce(room_preference.hidden, 0) = 1 OR room_preference.muted_until > ${now}`
  return db
    .selectFrom('user_room')
    .leftJoin('room_preference', 'room_preference.room_id', 'user_room.room_id')
    .select([
      'user_room.workspace_id',
      sql<number>`sum(CASE WHEN ${isQuiet} THEN 0
        WHEN coalesce(room_preference.marked_unread, 0) = 1 OR ${countUnread(roomId, userId)} > 0 THEN 1
        ELSE 0 END)`.as('unread_rooms'),
      sql<number>`max(CASE WHEN ${isQuiet} THEN 0 ELSE ${hasUnreadMention(roomId, userId)} END)`.as('mentioned'),
    ])
    .groupBy('user_room.workspace_id')
    .$narrowType<{ workspace_id: NotNull }>()
}

export default selectWorkspaceUnread
