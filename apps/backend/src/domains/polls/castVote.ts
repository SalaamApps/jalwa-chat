import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import InvalidIdError from '../../errors/InvalidIdError.ts'
import InvalidVoteError from '../../errors/InvalidVoteError.ts'
import PollClosedError from '../../errors/PollClosedError.ts'
import assertCan from '../../permissions/assertCan.ts'
import capClientTime from '../messages/capClientTime.ts'
import findPollOrFail from './findPollOrFail.ts'

type CastVote = {
  id: string
  pollId: string
  optionIds: string[]
  votedAt: Date
}

/**
 * Sets the actor's vote. A person has one vote per poll, which may pick several options if the poll allows it. The
 * later vote wins. A vote cast before the poll's closing time counts even if it arrives after, since it may have been
 * cast offline. A poll someone closed takes no more votes.
 */
const castVote = async (
  trx: Transaction<Database>,
  actor: Actor,
  { id, pollId, optionIds, votedAt }: CastVote,
  options: CanOptions = {},
) => {
  if (id !== makeKeyedId('poll_vote', pollId, actor.userId)) throw new InvalidIdError()

  const { poll, target } = await findPollOrFail(trx, actor, pollId)
  assertCan(actor, 'message.react', target, options)

  const cappedVotedAt = capClientTime(votedAt, new Date())
  if (poll.closed_at) throw new PollClosedError()
  if (poll.closes_at && cappedVotedAt.getTime() >= poll.closes_at.getTime()) throw new PollClosedError()

  const validOptionIds = new Set(poll.options.map((option) => option.id))
  const uniqueOptionIds = [...new Set(optionIds)]
  if (uniqueOptionIds.length === 0 || uniqueOptionIds.some((optionId) => !validOptionIds.has(optionId))) {
    throw new InvalidVoteError()
  }
  if (!poll.allows_multiple && uniqueOptionIds.length > 1) throw new InvalidVoteError()

  const previous = await trx.selectFrom('sync.poll_vote').select('option_ids').where('id', '=', id).executeTakeFirst()

  const written = await trx
    .insertInto('sync.poll_vote')
    .values({
      id,
      poll_id: pollId,
      room_id: poll.room_id,
      workspace_id: poll.workspace_id,
      room_period_id: poll.room_period_id,
      week: poll.week,
      user_id: actor.userId,
      option_ids: JSON.stringify(uniqueOptionIds.toSorted()),
      voted_at: cappedVotedAt,
    })
    .onConflict((conflict) =>
      conflict
        .column('id')
        .doUpdateSet((eb) => ({ option_ids: eb.ref('excluded.option_ids'), voted_at: eb.ref('excluded.voted_at') }))
        .whereRef('sync.poll_vote.voted_at', '<', 'excluded.voted_at'),
    )
    .returning('option_ids')
    .executeTakeFirst()

  // A first vote is its own record, so only a change is logged
  if (!previous || !written || JSON.stringify(previous.option_ids) === JSON.stringify(written.option_ids)) return

  await recordAuditEvent(trx, {
    organisationId: target.organisationId,
    workspaceId: target.workspaceId,
    actorUserId: actor.userId,
    action: 'poll.change_vote',
    subjectType: 'poll',
    subjectId: pollId,
    details: { roomId: poll.room_id, from: previous.option_ids, to: written.option_ids },
  })
}

export default castVote
