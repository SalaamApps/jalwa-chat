import { z } from 'zod'

import sendScheduledMessage from '../../domains/scheduling/sendScheduledMessage.ts'
import defineJobKind from '../JobKind.ts'

// Posts a scheduled message once it falls due
const sendScheduledMessageJob = defineJobKind({
  name: 'send_scheduled_message',
  lane: 'urgent',
  schema: z.object({ scheduledMessageId: z.uuid() }),
  maxAttempts: 10,
  leaseMs: 60 * 1000, // 1 min
  backoffMs: (attempts) => attempts * 30 * 1000, // 30 secs, 1 min, 1.5...
  run: async ({ db }, { scheduledMessageId }) => {
    await sendScheduledMessage(db, scheduledMessageId)
  },
})

export default sendScheduledMessageJob
