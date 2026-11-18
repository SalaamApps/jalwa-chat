import { z } from 'zod'

import findPushRecipients from '../../domains/push/findPushRecipients.ts'
import renderPushText from '../../domains/push/renderPushText.ts'
import defineJobKind from '../JobKind.ts'

const BATCH_SIZE = 500

/**
 * Pushes a new message to the devices that should hear about it, in batches of 500, and forgets push tokens Apple or
 * Google say are no longer valid. A message removed or deleted before this runs pushes nothing. Tried once more on
 * failure, since a retry may push to some devices twice.
 */
const pushMessageJob = defineJobKind({
  name: 'push_message',
  lane: 'urgent',
  schema: z.object({ messageId: z.uuid() }),
  maxAttempts: 2,
  leaseMs: 5 * 60 * 1000, // 5 mins
  backoffMs: () => 30 * 1000, // 30 secs
  run: async ({ db, push }, { messageId }) => {
    const message = await db
      .selectFrom('sync.message')
      .selectAll()
      .where('id', '=', messageId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst()
    if (!message) return
    const room = await db
      .selectFrom('app.room')
      .select('name')
      .where('id', '=', message.room_id)
      .where('deleted_at', 'is', null)
      .executeTakeFirst()
    if (!room) return

    const recipients = await findPushRecipients(db, message)
    if (recipients.length === 0) return
    const { title, body } = await renderPushText(db, message, room.name)

    for (let start = 0; start < recipients.length; start += BATCH_SIZE) {
      const { invalidTokens } = await push.send(
        recipients.slice(start, start + BATCH_SIZE).map((recipient) => ({
          platform: recipient.platform,
          token: recipient.token,
          title,
          body,
          roomId: message.room_id,
          messageId: message.id,
          important: recipient.important,
        })),
      )
      if (invalidTokens.length > 0) {
        await db.updateTable('app.device').set({ push_token: null }).where('push_token', 'in', invalidTokens).execute()
      }
    }
  },
})

export default pushMessageJob
