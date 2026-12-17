import { z } from 'zod'

import deleteAccount from '../../domains/accounts/deleteAccount.ts'
import defineJobKind from '../JobKind.ts'

const BATCH_SIZE = 100
const RETRY_AFTER_MS = 24 * 60 * 60 * 1000 // 1 day

/**
 * Every hour: deletes accounts whose 30 days since they asked are up. Each is its own transaction. One that fails, such
 * as an owner who has since become their organisation's last, is logged and tried again a day later, so it never
 * holds a place in the batch that others are waiting for.
 */
const deleteDueAccountsJob = defineJobKind({
  name: 'delete_due_accounts',
  lane: 'bulk',
  schema: z.object({}),
  maxAttempts: 3,
  leaseMs: 5 * 60 * 1000, // 5 mins
  backoffMs: () => 60 * 1000, // 1 min
  everyMs: 60 * 60 * 1000, // 1 hour
  run: async ({ db }) => {
    const due = await db
      .selectFrom('app.user')
      .select('id')
      .where('deletion_due_at', '<=', new Date())
      .where('deleted_at', 'is', null)
      .orderBy('deletion_due_at')
      .limit(BATCH_SIZE)
      .execute()

    for (const user of due) {
      try {
        await db.transaction().execute(async (trx) => {
          // Taken again under a lock, as they may have signed in and kept it since
          const stillDue = await trx
            .selectFrom('app.user')
            .select('id')
            .where('id', '=', user.id)
            .where('deletion_due_at', '<=', new Date())
            .where('deleted_at', 'is', null)
            .forUpdate()
            .executeTakeFirst()
          if (stillDue) await deleteAccount(trx, { userId: user.id })
        })
      } catch (error) {
        // shortcut: an owner who became their organisation's last is retried daily for ever; tell them if it happens
        console.error('[JOBS] Could not delete an account', user.id, error)
        await db
          .updateTable('app.user')
          .set({ deletion_due_at: new Date(Date.now() + RETRY_AFTER_MS) })
          .where('id', '=', user.id)
          .where('deletion_due_at', 'is not', null)
          .execute()
      }
    }
  },
})

export default deleteDueAccountsJob
