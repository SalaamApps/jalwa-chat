import { setTimeout } from 'node:timers/promises'

import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'

const BATCH_SIZE = 500
const PAUSE_BETWEEN_BATCHES_MS = 100

/**
 * Moves a room's member rows into its current history period, so someone added from when they join has the whole
 * member list. Runs in batches outside the room's lock, so a room of thousands never holds up posting, and pauses
 * between them so replication keeps up.
 *
 * Skips rows another transaction holds, so it never waits on a grant and never deadlocks with one. If any are left
 * at the end, it fails, and the job runs again later.
 */
const moveMembersToCurrentPeriod = async (db: Kysely<Database>, roomId: string) => {
  const room = await db.selectFrom('app.room').select('current_period_id').where('id', '=', roomId).executeTakeFirst()
  if (!room?.current_period_id) return

  for (;;) {
    const result = await db
      .updateTable('sync.room_member')
      .set({ room_period_id: room.current_period_id })
      .where('id', 'in', (eb) =>
        eb
          .selectFrom('sync.room_member')
          .select('id')
          .where('room_id', '=', roomId)
          .where((eb) => eb.or([eb('room_period_id', 'is', null), eb('room_period_id', '!=', room.current_period_id)]))
          .orderBy('id')
          .limit(BATCH_SIZE)
          .forUpdate()
          .skipLocked(),
      )
      .executeTakeFirst()

    if (Number(result.numUpdatedRows) < BATCH_SIZE) break
    await setTimeout(PAUSE_BETWEEN_BATCHES_MS)
  }

  const left = await db
    .selectFrom('sync.room_member')
    .select('id')
    .where('room_id', '=', roomId)
    .where((eb) => eb.or([eb('room_period_id', 'is', null), eb('room_period_id', '!=', room.current_period_id)]))
    .limit(1)
    .executeTakeFirst()
  if (left) throw new Error('Some member rows were locked and are not in the current period yet')
}

export default moveMembersToCurrentPeriod
