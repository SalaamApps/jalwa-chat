import { MessageRevisionReason } from '@jalwa/shared/messages'
import { z } from 'zod'

import removeMessages from '../../domains/messages/removeMessages.ts'
import defineJobKind from '../JobKind.ts'

const BATCH_SIZE = 500
// The rest wait for the next minute's run
const MAX_BATCHES_PER_RUN = 20

/**
 * Every minute: archives and removes messages past their room's auto-delete time, in batches of their own
 * transactions. A message someone is editing or deleting right now is skipped and taken next time.
 */
const removeExpiredMessagesJob = defineJobKind({
  name: 'remove_expired_messages',
  lane: 'bulk',
  schema: z.object({}),
  maxAttempts: 3,
  leaseMs: 5 * 60 * 1000, // 5 mins
  backoffMs: () => 60 * 1000, // 1 min
  everyMs: 60 * 1000, // 1 min
  run: async ({ db }) => {
    for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch++) {
      const removed = await db.transaction().execute(async (trx) => {
        const messages = await trx
          .selectFrom('sync.message')
          .selectAll()
          .where('expires_at', '<=', new Date())
          .orderBy('expires_at')
          .limit(BATCH_SIZE)
          .forUpdate()
          .skipLocked()
          .execute()
        await removeMessages(trx, messages, { reason: MessageRevisionReason.expired })
        return messages.length
      })
      if (removed < BATCH_SIZE) return
    }
  },
})

export default removeExpiredMessagesJob
