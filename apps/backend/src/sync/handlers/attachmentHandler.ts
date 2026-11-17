import { AttachmentPutSchema } from '@jalwa/shared/uploads/tableSchemas'
import { UploadOperation } from '@jalwa/shared/uploads/UploadBatch'

import addAttachment from '../../domains/files/addAttachment.ts'
import parseData from '../parseData.ts'
import type { TableHandler } from '../UploadContext.ts'

// Attachments are added with their message and go with it. They are never changed or removed on their own.
const attachmentHandler: TableHandler = {
  put: async ({ trx, actor, storage, transactionEntries }, entry) => {
    const data = parseData(AttachmentPutSchema, entry.data)

    // A forwarded copy's attachments are copied by the forward's handler, from the original
    const isForwardedCopy = transactionEntries.some(
      (other) =>
        other.type === 'message_forward' &&
        other.op === UploadOperation.put &&
        other.data?.message_id === data.message_id,
    )
    if (isForwardedCopy) return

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
      },
      { via: 'upload' },
    )
  },
}

export default attachmentHandler
