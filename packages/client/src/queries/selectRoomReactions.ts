import type { Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// Every reaction in a room, oldest first, read once for the room rather than once per message
const selectRoomReactions = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db
    .selectFrom('message_reaction')
    .select(['message_id', 'user_id', 'emoji'])
    .where('room_id', '=', roomId)
    .orderBy('reacted_at')
    .$narrowType<{ message_id: NotNull; user_id: NotNull; emoji: NotNull }>()

export default selectRoomReactions
