import { ReadCursorPutSchema } from '@jalwa/shared/uploads/tableSchemas'

import setReadCursor from '../../domains/reading/setReadCursor.ts'
import parseData from '../parseData.ts'
import type { TableHandler, UploadContext } from '../UploadContext.ts'
import type { CrudEntry } from '@jalwa/shared/uploads/UploadBatch'

const write = async (context: UploadContext, entry: CrudEntry, data: Record<string, unknown>) => {
  const parsed = parseData(ReadCursorPutSchema, data)
  await setReadCursor(
    context.trx,
    context.actor,
    {
      id: entry.id,
      roomId: parsed.room_id,
      threadId: parsed.thread_id ?? null,
      threadUserId: parsed.thread_user_id ?? null,
      readSeq: parsed.read_seq,
      receivedSeq: parsed.received_seq ?? parsed.read_seq,
    },
    { via: 'upload' },
  )
}

const readCursorHandler: TableHandler = {
  put: (context, entry) => write(context, entry, entry.data ?? {}),

  // A change carries only the positions that moved, so the rest comes from the row
  patch: async (context, entry) => {
    const row = await context.trx
      .selectFrom('sync.read_cursor')
      .select(['room_id', 'thread_id', 'thread_user_id', 'read_seq', 'received_seq'])
      .where('id', '=', entry.id)
      .where('user_id', '=', context.actor.userId)
      .executeTakeFirst()

    await write(context, entry, { ...row, ...entry.data })
  },
}

export default readCursorHandler
