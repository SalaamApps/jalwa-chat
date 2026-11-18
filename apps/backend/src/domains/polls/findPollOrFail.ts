import type { Actor } from '@jalwa/shared/permissions/Actor'
import canReadPeriod from '@jalwa/shared/permissions/canReadPeriod'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import ParentMissingError from '../../errors/ParentMissingError.ts'

/**
 * Reads a poll and its room's ids, holding the poll's row so a vote and closing the poll happen one at a time. A poll
 * from a history period the actor cannot read is missing, as far as they are concerned.
 */
const findPollOrFail = async (trx: Transaction<Database>, actor: Actor, pollId: string) => {
  const poll = await trx.selectFrom('sync.poll').selectAll().where('id', '=', pollId).forUpdate().executeTakeFirst()
  if (!poll) throw new ParentMissingError()
  if (!canReadPeriod(actor, poll.room_id, poll.room_period_id)) throw new ParentMissingError()

  const room = await trx
    .selectFrom('app.room')
    .select('organisation_id')
    .where('id', '=', poll.room_id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!room) throw new ParentMissingError()

  return {
    poll,
    target: {
      type: 'room' as const,
      organisationId: room.organisation_id,
      workspaceId: poll.workspace_id,
      roomId: poll.room_id,
    },
  }
}

export default findPollOrFail
