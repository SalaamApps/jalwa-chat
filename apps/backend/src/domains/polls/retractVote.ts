import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import PollClosedError from '../../errors/PollClosedError.ts'
import findPollOrFail from './findPollOrFail.ts'

// Takes back the actor's vote while the poll is open. Taking back a vote that is not there changes nothing.
const retractVote = async (trx: Transaction<Database>, actor: Actor, { pollId }: { pollId: string }) => {
  const { poll } = await findPollOrFail(trx, actor, pollId)
  if (poll.closed_at || (poll.closes_at && poll.closes_at.getTime() <= Date.now())) throw new PollClosedError()

  await trx.deleteFrom('sync.poll_vote').where('poll_id', '=', pollId).where('user_id', '=', actor.userId).execute()
}

export default retractVote
