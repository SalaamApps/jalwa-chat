import { z } from 'zod'

import removeFromWorkspace from '../../domains/members/removeFromWorkspace.ts'
import defineJobKind from '../JobKind.ts'

const BATCH_SIZE = 100

/**
 * Every minute: takes guests whose end date has passed out of their workspace. Permission checks already refuse them
 * from that moment, so this only brings the projected rows in step. Each guest is their own transaction.
 */
const endGuestsJob = defineJobKind({
  name: 'end_guests',
  lane: 'bulk',
  schema: z.object({}),
  maxAttempts: 3,
  leaseMs: 5 * 60 * 1000, // 5 mins
  backoffMs: () => 60 * 1000, // 1 min
  everyMs: 60 * 1000, // 1 min
  run: async ({ db }) => {
    const ended = await db
      .selectFrom('sync.workspace_member')
      .select(['organisation_id', 'workspace_id', 'user_id'])
      .where('expires_at', '<=', new Date())
      .orderBy('expires_at')
      .limit(BATCH_SIZE)
      .execute()

    for (const guest of ended) {
      await db.transaction().execute(async (trx) => {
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
    }
  },
})

export default endGuestsJob
