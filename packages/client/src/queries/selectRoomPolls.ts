import { type InferResult, type Kysely, type NotNull, sql } from 'kysely'

import type { Database } from '../schema.ts'

/**
 * Every poll in a room, each with its votes and the people it asks to vote as JSON text, so a poll and its votes always come from one read and its
 * counts never show before its votes. A vote whose option_ids is not a JSON array counts for nothing rather than failing
 * the read.
 */
const selectRoomPolls = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db
    .selectFrom('poll')
    .selectAll()
    .select(
      sql<string>`(
        SELECT json_group_array(
          json_object(
            'user_id', user_id,
            'option_ids', CASE WHEN json_valid(option_ids) THEN
              CASE WHEN json_type(option_ids) = 'array' THEN json(option_ids) END
            END
          )
        )
        FROM poll_vote WHERE poll_vote.poll_id = poll.id
      )`.as('votes'),
    )
    .select(
      sql<string>`(SELECT json_group_array(user_id) FROM poll_recipient WHERE poll_recipient.poll_id = poll.id)`.as(
        'recipient_ids',
      ),
    )
    .where('room_id', '=', roomId)
    .$narrowType<{ message_id: NotNull; question: NotNull }>()

export type PollRow = InferResult<ReturnType<typeof selectRoomPolls>>[number]

export default selectRoomPolls
