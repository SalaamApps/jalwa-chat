import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'
import type { MessageRow } from './selectRoomMessages.ts'

// A room's pinned messages, the latest pinned first. A pin whose message is not on the device is left out.
const selectPinnedMessages = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db
    .selectFrom('message_pin')
    .innerJoin('message', 'message.id', 'message_pin.message_id')
    .selectAll('message')
    .where('message_pin.room_id', '=', roomId)
    .orderBy('message_pin.pinned_at', 'desc')
    .$castTo<MessageRow>()

export default selectPinnedMessages
