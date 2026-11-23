import { type Kysely, sql } from 'kysely'

import type { Database } from '../schema.ts'

// Columns the backend always sets on a message, so a synced row never lacks them
export type MessageRow = Database['message'] & {
  room_id: string
  author_user_id: string
  content: string
  client_created_at: string
}

/**
 * The newest messages of a room outside threads, oldest first. Messages still on their way to the backend have no
 * seq yet, so they sort last. Show more by raising the limit, which keeps the list live as messages arrive.
 */
const selectRoomMessages = (db: Kysely<Database>, { roomId, limit }: { roomId: string; limit: number }) =>
  db
    .selectFrom((eb) =>
      eb
        .selectFrom('message')
        .selectAll()
        .where('room_id', '=', roomId)
        .where('thread_id', 'is', null)
        .orderBy(sql`coalesce(seq, 9e15)`, 'desc')
        .orderBy('client_created_at', 'desc')
        .limit(limit)
        .as('page'),
    )
    .selectAll()
    .orderBy(sql`coalesce(seq, 9e15)`)
    .orderBy('client_created_at')
    .$castTo<MessageRow>()

export default selectRoomMessages
