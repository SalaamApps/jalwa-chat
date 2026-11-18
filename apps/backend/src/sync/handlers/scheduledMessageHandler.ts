import { ScheduledMessagePatchSchema, ScheduledMessagePutSchema } from '@jalwa/shared/uploads/tableSchemas'

import cancelScheduledMessage from '../../domains/scheduling/cancelScheduledMessage.ts'
import scheduleMessage from '../../domains/scheduling/scheduleMessage.ts'
import updateScheduledMessage from '../../domains/scheduling/updateScheduledMessage.ts'
import parseData from '../parseData.ts'
import type { TableHandler } from '../UploadContext.ts'

const scheduledMessageHandler: TableHandler = {
  put: async ({ trx, actor }, entry) => {
    const data = parseData(ScheduledMessagePutSchema, entry.data)
    await scheduleMessage(
      trx,
      actor,
      {
        id: entry.id,
        roomId: data.room_id,
        content: data.content,
        replyToMessageId: data.reply_to_message_id ?? null,
        threadId: data.thread_id ?? null,
        sendAt: data.send_at,
      },
      { via: 'upload' },
    )
  },

  patch: async ({ trx, actor }, entry) => {
    const data = parseData(ScheduledMessagePatchSchema, entry.data)
    await updateScheduledMessage(trx, actor, { id: entry.id, content: data.content, sendAt: data.send_at })
  },

  delete: ({ trx, actor }, entry) => cancelScheduledMessage(trx, actor, { id: entry.id }),
}

export default scheduledMessageHandler
