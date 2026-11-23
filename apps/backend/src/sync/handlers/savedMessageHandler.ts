import { SavedMessagePutSchema } from '@jalwa/shared/uploads/tableSchemas'
import type { CrudEntry } from '@jalwa/shared/uploads/UploadBatch'

import saveMessage from '../../domains/preferences/saveMessage.ts'
import unsaveMessage from '../../domains/preferences/unsaveMessage.ts'
import isStaleDelete from '../isStaleDelete.ts'
import parseData from '../parseData.ts'
import type { TableHandler, UploadContext } from '../UploadContext.ts'

const findRow = (context: UploadContext, id: string) =>
  context.trx
    .selectFrom('sync.saved_message')
    .select(['message_id', 'remind_at', 'saved_at'])
    .where('id', '=', id)
    .where('user_id', '=', context.actor.userId)
    .executeTakeFirst()

const write = async (context: UploadContext, entry: CrudEntry, data: Record<string, unknown>) => {
  const parsed = parseData(SavedMessagePutSchema, data)
  await saveMessage(
    context.trx,
    context.actor,
    {
      id: entry.id,
      messageId: parsed.message_id,
      remindAt: parsed.remind_at,
      completedAt: parsed.completed_at,
      savedAt: parsed.saved_at,
    },
    { via: 'upload' },
  )
}

const savedMessageHandler: TableHandler = {
  put: (context, entry) => write(context, entry, entry.data ?? {}),

  patch: async (context, entry) => write(context, entry, { ...(await findRow(context, entry.id)), ...entry.data }),

  delete: async (context, entry) => {
    const row = await findRow(context, entry.id)
    if (row && !isStaleDelete(entry, row.saved_at)) {
      await unsaveMessage(context.trx, context.actor, { messageId: row.message_id })
    }
  },
}

export default savedMessageHandler
