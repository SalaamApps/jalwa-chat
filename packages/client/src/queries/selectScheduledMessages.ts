import type { InferResult, Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// The person's messages waiting to be sent, the soonest first, with their room's name while the device holds it
const selectScheduledMessages = (db: Kysely<Database>) =>
  db
    .selectFrom('scheduled_message')
    .leftJoin('user_room', 'user_room.room_id', 'scheduled_message.room_id')
    .selectAll('scheduled_message')
    .select('user_room.name as room_name')
    .orderBy('scheduled_message.send_at')
    .$narrowType<{ room_id: NotNull; content: NotNull; send_at: NotNull }>()

export type ScheduledMessageRow = InferResult<ReturnType<typeof selectScheduledMessages>>[number]

export default selectScheduledMessages
