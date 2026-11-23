import type { Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

/**
 * The messages the person saved, in every workspace, the latest saved first, with any reminder. The message and room
 * are null when they are no longer on the device, such as after leaving the room.
 */
const selectSavedMessages = (db: Kysely<Database>) =>
  db
    .selectFrom('saved_message')
    .leftJoin('message', 'message.id', 'saved_message.message_id')
    .leftJoin('user_room', 'user_room.room_id', 'saved_message.room_id')
    .select([
      'saved_message.id',
      'saved_message.message_id',
      'saved_message.room_id',
      'saved_message.remind_at',
      'saved_message.completed_at',
      'saved_message.saved_at',
      'message.content',
      'message.author_user_id',
      'user_room.name as room_name',
    ])
    .orderBy('saved_message.saved_at', 'desc')
    .$narrowType<{ message_id: NotNull; room_id: NotNull; saved_at: NotNull }>()

export default selectSavedMessages
