import type { Transaction } from 'kysely'

import type { Database, Room } from '../../database/types.ts'
import getMessagePeriodId from './getMessagePeriodId.ts'

type FindMessagePeriodId = {
  authorUserId: string
  writtenAt: Date
}

// The history period a new message lands in, or null for a room with none. The caller holds the room's lock.
const findMessagePeriodId = async (
  trx: Transaction<Database>,
  room: Room,
  { authorUserId, writtenAt }: FindMessagePeriodId,
): Promise<string | null> => {
  if (!room.current_period_id) return null

  const [periods, authorPeriods] = await Promise.all([
    trx
      .selectFrom('app.room_period')
      .select(['id', 'start_seq', 'started_at'])
      .where('room_id', '=', room.id)
      .orderBy('start_seq')
      .execute(),
    trx
      .selectFrom('sync.member_period')
      .select('room_period_id')
      .where('room_id', '=', room.id)
      .where('user_id', '=', authorUserId)
      .execute(),
  ])

  const authorPeriodIds = new Set(authorPeriods.map((row) => row.room_period_id))
  const authorFirstPeriodId = periods.find((period) => authorPeriodIds.has(period.id))?.id ?? null

  return getMessagePeriodId(periods, writtenAt, authorFirstPeriodId)
}

export default findMessagePeriodId
