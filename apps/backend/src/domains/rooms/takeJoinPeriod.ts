import type { Transaction } from 'kysely'

import type { Database, Room } from '../../database/types.ts'
import enqueue from '../../jobs/enqueue.ts'
import moveMembersToPeriodJob from '../../jobs/kinds/moveMembersToPeriodJob.ts'

/**
 * The history period someone added from when they join reads from. Starts a new period unless the current one holds
 * no message yet, so adding 30 people at once starts at most one, and returns the room with it as its current period.
 * The caller holds the room's lock.
 *
 * Starting a period gives it to everyone who already reads the room by period, in the same transaction, and leaves
 * moving the room's member rows into it to a job.
 */
const takeJoinPeriod = async (trx: Transaction<Database>, room: Room): Promise<Room> => {
  const { last_seq: lastSeq } = await trx
    .selectFrom('app.room')
    .select('last_seq')
    .where('id', '=', room.id)
    .executeTakeFirstOrThrow()

  if (room.current_period_id) {
    const current = await trx
      .selectFrom('app.room_period')
      .select('start_seq')
      .where('id', '=', room.current_period_id)
      .executeTakeFirstOrThrow()

    // Room events do not count. A message written offline into an earlier period may count when it need not, which
    // only starts a period that was not needed.
    const message = await trx
      .selectFrom('sync.message')
      .select('id')
      .where('room_id', '=', room.id)
      .where('seq', '>=', current.start_seq)
      .limit(1)
      .executeTakeFirst()
    if (!message) return room
  }

  const period = await trx
    .insertInto('app.room_period')
    .values({ room_id: room.id, start_seq: lastSeq + 1 })
    .returning('id')
    .executeTakeFirstOrThrow()

  await trx.updateTable('app.room').set({ current_period_id: period.id }).where('id', '=', room.id).execute()

  // Everyone with the period before reads every period after their first
  if (room.current_period_id) {
    await trx
      .insertInto('sync.member_period')
      .columns(['room_id', 'room_period_id', 'user_id', 'sees_receipts'])
      .expression((eb) =>
        eb
          .selectFrom('sync.member_period')
          .select((eb) => ['room_id', eb.val(period.id).as('room_period_id'), 'user_id', 'sees_receipts'])
          .where('room_period_id', '=', room.current_period_id),
      )
      .execute()
  }

  await enqueue(trx, moveMembersToPeriodJob, { roomId: room.id }, { key: `move_members_to_period:${room.id}` })

  return { ...room, last_seq: lastSeq, current_period_id: period.id }
}

export default takeJoinPeriod
