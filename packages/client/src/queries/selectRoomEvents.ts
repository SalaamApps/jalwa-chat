import type { RoomEventType } from '@jalwa/shared/messages'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

// A room's events, such as someone joining, from a seq on, to place among the messages shown
const selectRoomEvents = (db: Kysely<Database>, { roomId, fromSeq }: { roomId: string; fromSeq: number }) =>
  db
    .selectFrom('room_event')
    .select(['id', 'room_id', 'seq', 'type', 'user_id', 'created_at'])
    .where('room_id', '=', roomId)
    .where('seq', '>=', fromSeq)
    .orderBy('seq')
    .$castTo<{ id: string; room_id: string; seq: number; type: RoomEventType; user_id: string; created_at: string }>()

export default selectRoomEvents
