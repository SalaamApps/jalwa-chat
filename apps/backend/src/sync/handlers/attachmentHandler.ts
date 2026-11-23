import { AttachmentPutSchema } from '@jalwa/shared/uploads/tableSchemas'

import addAttachment from '../../domains/files/addAttachment.ts'
import parseData from '../parseData.ts'
import { isForwardedCopy } from './messageHandler.ts'
import type { TableHandler } from '../UploadContext.ts'

// Attachments are added with their message and go with it. They are never changed or removed on their own.
const attachmentHandler: TableHandler = {
  put: async ({ trx, actor, storage, transactionEntries }, entry) => {
    const data = parseData(AttachmentPutSchema, entry.data)

    // A forwarded copy's attachments are copied by the forward's handler, from the original
    if (isForwardedCopy(transactionEntries, data.message_id)) return

    await addAttachment(
      trx,
      actor,
      storage,
      {
        id: entry.id,
        messageId: data.message_id,
        storedFileId: data.stored_file_id,
        position: data.position,
        kind: data.kind,
        name: data.name,
        width: data.width ?? null,
        height: data.height ?? null,
        durationMs: data.duration_ms ?? null,
        thumbhash: data.thumbhash ?? null,
        waveform: data.waveform ?? null,
      },
      { via: 'upload' },
    )
  },
}

export default attachmentHandler
