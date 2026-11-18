import { NotificationLevel } from '@jalwa/shared/preferences'
import { type Kysely, sql } from 'kysely'

import type { Database } from '../../database/types.ts'

const ROOMS_MAX = 10

/**
 * How many messages a person has not read in each room they have joined, most first, for the digest. Counts only
 * messages they can read, not their own, deleted ones, thread replies or those of people they hid, and leaves out
 * rooms whose notification level is none.
 */
const findUnreadByRoom = (db: Kysely<Database>, userId: string) =>
  db
    .selectFrom('sync.room_member')
    .innerJoin('app.room', 'app.room.id', 'sync.room_member.room_id')
    .leftJoin('sync.read_cursor', (join) =>
      join
        .onRef('sync.read_cursor.room_id', '=', 'sync.room_member.room_id')
        .onRef('sync.read_cursor.user_id', '=', 'sync.room_member.user_id')
        .on('sync.read_cursor.thread_id', 'is', null),
    )
    .leftJoin('sync.room_preference', (join) =>
      join
        .onRef('sync.room_preference.room_id', '=', 'sync.room_member.room_id')
        .onRef('sync.room_preference.user_id', '=', 'sync.room_member.user_id'),
    )
    .innerJoin('sync.message', (join) =>
      join
        .onRef('sync.message.room_id', '=', 'sync.room_member.room_id')
        .on('sync.message.seq', '>', sql<number>`coalesce(sync.read_cursor.read_seq, 0)`)
        .on('sync.message.thread_id', 'is', null)
        .on('sync.message.deleted_at', 'is', null)
        .on('sync.message.author_user_id', '!=', userId),
    )
    .select(['app.room.id as room_id', 'app.room.name'])
    .select((eb) => eb.fn.countAll<string>().as('unread'))
    .where('sync.room_member.user_id', '=', userId)
    .where('sync.room_member.left_at', 'is', null)
    .where('app.room.deleted_at', 'is', null)
    .where((eb) =>
      eb.or([
        eb('sync.room_preference.notification_level', 'is', null),
        eb('sync.room_preference.notification_level', '!=', NotificationLevel.none),
      ]),
    )
    // Readable: the room in full, or the message's history period
    .where((eb) =>
      eb.or([
        eb.exists(
          eb
            .selectFrom('sync.room_reader')
            .select('sync.room_reader.id')
            .whereRef('sync.room_reader.room_id', '=', 'sync.room_member.room_id')
            .where('sync.room_reader.user_id', '=', userId),
        ),
        eb.exists(
          eb
            .selectFrom('sync.member_period')
            .select('sync.member_period.id')
            .whereRef('sync.member_period.room_period_id', '=', 'sync.message.room_period_id')
            .where('sync.member_period.user_id', '=', userId),
        ),
      ]),
    )
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('sync.hidden_person')
            .select('sync.hidden_person.id')
            .where('sync.hidden_person.user_id', '=', userId)
            .whereRef('sync.hidden_person.hidden_user_id', '=', 'sync.message.author_user_id'),
        ),
      ),
    )
    .groupBy(['app.room.id', 'app.room.name'])
    .orderBy('unread', 'desc')
    .limit(ROOMS_MAX)
    .execute()

export default findUnreadByRoom
