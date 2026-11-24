import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'
import upsert from './_upsert.ts'

type CastVote = {
  pollId: string
  roomId: string
  workspaceId: string
  userId: string
  // The options the person's vote now holds, from pickPollOption. None takes the vote away.
  optionIds: string[]
}

const castVote = async (db: Kysely<Database>, { pollId, roomId, workspaceId, userId, optionIds }: CastVote) => {
  const id = makeKeyedId('poll_vote', pollId, userId)
  if (optionIds.length === 0) {
    await db.deleteFrom('poll_vote').where('id', '=', id).execute()
    return
  }
  await db.transaction().execute((trx) =>
    upsert(trx, 'poll_vote', id, {
      poll_id: pollId,
      room_id: roomId,
      workspace_id: workspaceId,
      user_id: userId,
      option_ids: JSON.stringify(optionIds),
      voted_at: new Date().toISOString(),
    }),
  )
}

export default castVote
