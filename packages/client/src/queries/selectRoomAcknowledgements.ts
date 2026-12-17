import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

// Who has acknowledged each of a room's @important messages
const selectRoomAcknowledgements = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db
    .selectFrom('message_acknowledgement')
    .select(['message_id', 'user_id'])
    .where('room_id', '=', roomId)
    .$narrowType<{ message_id: string; user_id: string }>()

export default selectRoomAcknowledgements
