import type { Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// How far each member of a room has read and received it, the furthest read first, with the room's newest seq to compare against
const selectReadReceipts = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db
    .selectFrom('room_receipt')
    .select(['room_id', 'user_id', 'read_seq', 'received_seq'])
    .select((eb) =>
      eb
        .selectFrom('message')
        .select((inner) => inner.fn.max('seq').as('seq'))
        .where('room_id', '=', roomId)
        .where('thread_id', 'is', null)
        .as('newest_seq'),
    )
    .where('room_id', '=', roomId)
    .orderBy('read_seq', 'desc')
    .$narrowType<{ user_id: NotNull; read_seq: NotNull }>()

export default selectReadReceipts
