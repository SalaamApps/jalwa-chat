import type { Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// One support conversation, which an admin opens from the inbox, as their room list never holds it
const selectSupportConversation = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db
    .selectFrom('support_conversation')
    .selectAll()
    .where('room_id', '=', roomId)
    .$narrowType<{ room_id: NotNull; workspace_id: NotNull; user_id: NotNull; waiting: NotNull }>()

export default selectSupportConversation
