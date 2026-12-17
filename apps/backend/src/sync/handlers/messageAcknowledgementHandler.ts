import { MessageAcknowledgementPutSchema } from '@jalwa/shared/uploads/tableSchemas'

import acknowledgeMessage from '../../domains/acknowledgements/acknowledgeMessage.ts'
import parseData from '../parseData.ts'
import type { TableHandler } from '../UploadContext.ts'

// An acknowledgement is only ever added: it can't be changed or taken back
const messageAcknowledgementHandler: TableHandler = {
  put: async ({ trx, actor }, entry) => {
    const data = parseData(MessageAcknowledgementPutSchema, entry.data)
    await acknowledgeMessage(
      trx,
      actor,
      { id: entry.id, messageId: data.message_id, acknowledgedAt: data.acknowledged_at },
      { via: 'upload' },
    )
  },
}

export default messageAcknowledgementHandler
