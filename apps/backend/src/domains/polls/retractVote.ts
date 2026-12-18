import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import PollClosedError from '../../errors/PollClosedError.ts'
import findPollOrFail from './findPollOrFail.ts'

// Takes back the actor's vote while the poll is open. Taking back a vote that is not there changes nothing.
const retractVote = async (trx: Transaction<Database>, actor: Actor, { pollId }: { pollId: string }) => {
  const { poll, target } = await findPollOrFail(trx, actor, pollId)
  if (poll.closed_at || (poll.closes_at && poll.closes_at.getTime() <= Date.now())) throw new PollClosedError()

  const retracted = await trx
    .deleteFrom('sync.poll_vote')
    .where('poll_id', '=', pollId)
    .where('user_id', '=', actor.userId)
    .returning('option_ids')
    .executeTakeFirst()
  if (!retracted) return

  await recordAuditEvent(trx, {
    organisationId: target.organisationId,
    workspaceId: target.workspaceId,
    actorUserId: actor.userId,
    action: 'poll.retract_vote',
    subjectType: 'poll',
    subjectId: pollId,
    details: { roomId: poll.room_id, optionIds: retracted.option_ids },
  })
}

export default retractVote
