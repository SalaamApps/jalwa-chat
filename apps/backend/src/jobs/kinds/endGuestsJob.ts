import type { Kysely } from 'kysely'
import { z } from 'zod'

import type { Database } from '../../database/types.ts'
import removeFromWorkspace from '../../domains/members/removeFromWorkspace.ts'
import defineJobKind from '../JobKind.ts'

const BATCH_SIZE = 100
// The rest wait for the next run
const MAX_BATCHES_PER_RUN = 20

/**
 * Every 10 seconds: takes guests whose end date has passed out of their workspace. HTTP permission checks refuse them from
 * that moment, but their devices keep receiving rooms until this removes the projected rows the streams read. Each
 * guest is their own transaction, and one that fails is logged and left for the next run, so it cannot hold up the
 * others.
 */
const endGuestsJob = defineJobKind({
  name: 'end_guests',
  // Urgent, since it takes away access, and a long import in the bulk lane would hold it back
  lane: 'urgent',
  schema: z.object({}),
  maxAttempts: 3,
  leaseMs: 5 * 60 * 1000, // 5 mins
  backoffMs: () => 60 * 1000, // 1 min
  // Often, since a guest's devices keep syncing until this removes the rows the streams read
  everyMs: 10 * 1000, // 10 secs
  run: async ({ db }) => {
    for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch++) {
      const ended = await db
        .selectFrom('sync.workspace_member')
        .select(['organisation_id', 'workspace_id', 'user_id'])
        .where('expires_at', '<=', new Date())
        .orderBy('expires_at')
        .limit(BATCH_SIZE)
        .execute()

      let removed = 0
      for (const guest of ended) {
        try {
          await endGuest(db, guest)
          removed += 1
        } catch (error) {
          console.error('[JOBS] Could not end a guest', guest, error)
        }
      }

      // A short batch was the last, and one where every guest failed would only fail again
      if (ended.length < BATCH_SIZE || removed === 0) return
    }
  },
})

type Guest = { organisation_id: string; workspace_id: string; user_id: string }

const endGuest = (db: Kysely<Database>, guest: Guest) =>
  db.transaction().execute(async (trx) => {
    // Taken again under a lock, since the guest may have been given a new end date since
    const stillEnded = await trx
      .selectFrom('sync.workspace_member')
      .select('id')
      .where('workspace_id', '=', guest.workspace_id)
      .where('user_id', '=', guest.user_id)
      .where('expires_at', '<=', new Date())
      .forUpdate()
      .executeTakeFirst()
    if (!stillEnded) return

    await removeFromWorkspace(trx, {
      organisationId: guest.organisation_id,
      workspaceId: guest.workspace_id,
      userId: guest.user_id,
      removedByUserId: null,
      reason: 'guest_ended',
    })
  })

export default endGuestsJob
