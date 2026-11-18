import { ATTACHMENTS_PER_MESSAGE_MAX } from '@jalwa/shared/limits'
import { MessageForwardPutSchema, MessagePutSchema } from '@jalwa/shared/uploads/tableSchemas'
import { UploadOperation } from '@jalwa/shared/uploads/UploadBatch'
import { z } from 'zod'

import forwardMessage from '../../domains/forwarding/forwardMessage.ts'
import ParentMissingError from '../../errors/ParentMissingError.ts'
import parseData from '../parseData.ts'
import type { TableHandler } from '../UploadContext.ts'

// What this handler reads of the copy's attachment rows, which the attachment handler leaves to it
const ForwardedAttachmentSchema = z.object({
  position: z
    .number()
    .int()
    .min(0)
    .max(ATTACHMENTS_PER_MESSAGE_MAX - 1),
})
const ForwardedAttachmentIdSchema = z.uuid()

/**
 * A device forwards by writing, in one local transaction, the copy as a message, this row beside it, and the copy's
 * attachments. The message and attachment handlers leave those to this one, which posts the copy after checking it
 * against the original.
 */
const messageForwardHandler: TableHandler = {
  put: async ({ trx, actor, transactionEntries }, entry) => {
    const data = parseData(MessageForwardPutSchema, entry.data)

    const messageEntry = transactionEntries.find(
      (other) => other.type === 'message' && other.op === UploadOperation.put && other.id === data.message_id,
    )
    if (!messageEntry) throw new ParentMissingError()
    const message = parseData(MessagePutSchema, messageEntry.data)

    const attachmentIds: string[] = []
    for (const other of transactionEntries) {
      if (
        other.type !== 'attachment' ||
        other.op !== UploadOperation.put ||
        other.data?.message_id !== data.message_id
      ) {
        continue
      }
      const { position } = parseData(ForwardedAttachmentSchema, other.data)
      attachmentIds[position] = parseData(ForwardedAttachmentIdSchema, other.id)
    }

    await forwardMessage(
      trx,
      actor,
      {
        messageId: data.message_id,
        forwardId: entry.id,
        sourceMessageId: data.original_message_id,
        roomId: message.room_id,
        content: message.content,
        attachmentIds,
        clientCreatedAt: message.client_created_at,
      },
      { via: 'upload' },
    )
  },
}

export default messageForwardHandler
