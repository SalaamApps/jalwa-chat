import type { Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// Where a room's forwarded messages came from
const selectRoomForwards = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db
    .selectFrom('message_forward')
    .select(['message_id', 'original_room_id', 'original_author_name'])
    .where('room_id', '=', roomId)
    .$narrowType<{ message_id: NotNull }>()

export default selectRoomForwards
