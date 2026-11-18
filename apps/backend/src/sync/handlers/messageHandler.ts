import { MessagePatchSchema, MessagePutSchema } from '@jalwa/shared/uploads/tableSchemas'
import { UploadOperation } from '@jalwa/shared/uploads/UploadBatch'

import deleteMessage from '../../domains/messages/deleteMessage.ts'
import editMessage from '../../domains/messages/editMessage.ts'
import postMessage from '../../domains/messages/postMessage.ts'
import ValidationError from '../../errors/ValidationError.ts'
import parseData from '../parseData.ts'
import type { TableHandler } from '../UploadContext.ts'

const UPLOAD = { via: 'upload' } as const

// A message the same local transaction forwards is posted by the forward's handler, which checks it against the original
// and copies its attachments
export const isForwardedCopy = (
  entries: readonly { type: string; op: UploadOperation; data?: Record<string, unknown> | null }[],
  messageId: string,
) =>
  entries.some(
    (entry) =>
      entry.type === 'message_forward' && entry.op === UploadOperation.put && entry.data?.message_id === messageId,
  )

const messageHandler: TableHandler = {
  put: async ({ trx, actor, transactionEntries }, entry) => {
    if (isForwardedCopy(transactionEntries, entry.id)) return
    const data = parseData(MessagePutSchema, entry.data)

    await postMessage(
      trx,
      actor,
      {
        id: entry.id,
        roomId: data.room_id,
        content: data.content,
        replyToMessageId: data.reply_to_message_id ?? null,
        threadId: data.thread_id ?? null,
        threadUserId: data.thread_user_id ?? null,
        clientCreatedAt: data.client_created_at,
      },
      UPLOAD,
    )
  },

  // A change sets deleted_at to delete, or content with edited_at to edit
  patch: async ({ trx, actor }, entry) => {
    const data = parseData(MessagePatchSchema, entry.data)

    if (data.deleted_at) {
      await deleteMessage(trx, actor, { messageId: entry.id }, UPLOAD)
      return
    }

    if (data.content === undefined) return
    if (!data.edited_at) {
      throw new ValidationError([{ path: 'edited_at', message: 'An edit needs the time it was made.' }])
    }

    await editMessage(
      trx,
      actor,
      { messageId: entry.id, content: data.content, editedAt: data.edited_at, editBaseAt: data.edit_base_at ?? null },
      UPLOAD,
    )
  },

  delete: async ({ trx, actor }, entry) => {
    await deleteMessage(trx, actor, { messageId: entry.id }, UPLOAD)
  },
}

export default messageHandler
