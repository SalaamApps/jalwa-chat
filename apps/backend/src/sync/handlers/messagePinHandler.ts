import { MessagePinPutSchema } from '@jalwa/shared/uploads/tableSchemas'

import pinMessage from '../../domains/pins/pinMessage.ts'
import unpinMessage from '../../domains/pins/unpinMessage.ts'
import parseData from '../parseData.ts'
import type { TableHandler } from '../UploadContext.ts'

const messagePinHandler: TableHandler = {
  put: async ({ trx, actor }, entry) => {
    const data = parseData(MessagePinPutSchema, entry.data)
    await pinMessage(trx, actor, { id: entry.id, messageId: data.message_id }, { via: 'upload' })
  },

  // Unpinning one that is not pinned changes nothing
  delete: async ({ trx, actor }, entry) => {
    const pin = await trx
      .selectFrom('sync.message_pin')
      .select('message_id')
      .where('id', '=', entry.id)
      .executeTakeFirst()
    if (pin) await unpinMessage(trx, actor, { messageId: pin.message_id }, { via: 'upload' })
  },
}

export default messagePinHandler
