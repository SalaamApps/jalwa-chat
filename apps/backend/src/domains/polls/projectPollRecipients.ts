import { sql, type Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import findAskedMembers from '../projections/findAskedMembers.ts'
import type { ProjectionScope } from '../projections/ProjectionScope.ts'

/**
 * Recomputes who each open poll that asks for votes asks, within the scope, by findAskedMembers' rules, as for a task.
 * A poll closed, or past its closing time, keeps who it asked.
 */
const projectPollRecipients = async (trx: Transaction<Database>, scope: ProjectionScope & { pollIds?: string[] }) => {
  if (scope.userIds?.length === 0) return

  const polls = await trx
    .selectFrom('sync.poll')
    .innerJoin('sync.message', 'sync.message.id', 'sync.poll.message_id')
    .select([
      'sync.poll.id',
      'sync.poll.room_id',
      'sync.poll.workspace_id',
      'sync.poll.room_period_id',
      'sync.poll.week',
      'sync.poll.chosen_user_ids',
      'sync.message.author_user_id as sender_user_id',
    ])
    .where('sync.poll.asks_votes', '=', true)
    .where('sync.poll.closed_at', 'is', null)
    .where((eb) => eb.or([eb('sync.poll.closes_at', 'is', null), eb('sync.poll.closes_at', '>', sql<Date>`now()`)]))
    .$if('roomId' in scope, (query) => query.where('sync.poll.room_id', '=', 'roomId' in scope ? scope.roomId : ''))
    .$if('workspaceId' in scope, (query) =>
      query.where('sync.poll.workspace_id', '=', 'workspaceId' in scope ? scope.workspaceId : ''),
    )
    .$if(Boolean(scope.pollIds), (query) => query.where('sync.poll.id', 'in', scope.pollIds ?? []))
    .execute()
  if (polls.length === 0) return

  const [askedByPollId, existing] = await Promise.all([
    findAskedMembers(trx, polls, scope.userIds),
    trx
      .selectFrom('sync.poll_recipient')
      .select(['id', 'poll_id', 'user_id'])
      .where(
        'poll_id',
        'in',
        polls.map((poll) => poll.id),
      )
      .$if(Boolean(scope.userIds), (query) => query.where('user_id', 'in', scope.userIds ?? []))
      .execute(),
  ])

  const desired = polls.flatMap((poll) =>
    (askedByPollId.get(poll.id) ?? []).map((userId) => ({
      poll_id: poll.id,
      room_id: poll.room_id,
      workspace_id: poll.workspace_id,
      room_period_id: poll.room_period_id,
      week: poll.week,
      user_id: userId,
    })),
  )

  const getKey = (row: { poll_id: string; user_id: string }) => `${row.poll_id}:${row.user_id}`
  const desiredKeys = new Set(desired.map(getKey))
  const existingKeys = new Set(existing.map(getKey))

  const staleIds = existing.filter((row) => !desiredKeys.has(getKey(row))).map((row) => row.id)
  if (staleIds.length > 0) await trx.deleteFrom('sync.poll_recipient').where('id', 'in', staleIds).execute()

  const missing = desired.filter((row) => !existingKeys.has(getKey(row)))
  if (missing.length > 0) {
    await trx
      .insertInto('sync.poll_recipient')
      .values(missing)
      .onConflict((conflict) => conflict.columns(['poll_id', 'user_id']).doNothing())
      .execute()
  }
}

export default projectPollRecipients
