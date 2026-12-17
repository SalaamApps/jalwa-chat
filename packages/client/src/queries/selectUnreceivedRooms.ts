import { type Kysely, type NotNull, sql } from 'kysely'

import type { Database } from '../schema.ts'

/**
 * The person's rooms whose newest message on the device is past their received position, with that message's seq, for
 * markReceived. A room with no cursor is left out: the server makes a member's as they join, so it is on its way, and
 * someone reading a room they aren't in has none. The device holds only the person's own cursors.
 */
const selectUnreceivedRooms = (db: Kysely<Database>) =>
  db
    .selectFrom((eb) =>
      eb
        .selectFrom('user_room')
        .select('user_room.room_id')
        .select(
          sql<number | null>`(SELECT max(message.seq) FROM message
            WHERE message.room_id = user_room.room_id AND message.thread_id IS NULL)`.as('newest_seq'),
        )
        .select(
          sql<number | null>`(SELECT received_seq FROM read_cursor WHERE read_cursor.room_id = user_room.room_id
            AND read_cursor.thread_id IS NULL AND read_cursor.thread_user_id IS NULL)`.as('received_seq'),
        )
        .as('room'),
    )
    .select(['room.room_id', 'room.newest_seq'])
    .whereRef('room.newest_seq', '>', 'room.received_seq')
    .$narrowType<{ room_id: NotNull; newest_seq: NotNull }>()

export default selectUnreceivedRooms
