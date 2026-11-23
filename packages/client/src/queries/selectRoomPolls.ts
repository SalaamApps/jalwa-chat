import type { InferResult, Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// Every poll in a room
export const selectRoomPolls = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db
    .selectFrom('poll')
    .selectAll()
    .where('room_id', '=', roomId)
    .$narrowType<{ message_id: NotNull; question: NotNull }>()

// Every vote on a room's polls
export const selectRoomVotes = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db
    .selectFrom('poll_vote')
    .select(['poll_id', 'user_id', 'option_ids'])
    .where('room_id', '=', roomId)
    .$narrowType<{ poll_id: NotNull; user_id: NotNull }>()

export type PollRow = InferResult<ReturnType<typeof selectRoomPolls>>[number]
export type VoteRow = InferResult<ReturnType<typeof selectRoomVotes>>[number]
