import { RoomPreferencePutSchema } from '@jalwa/shared/uploads/tableSchemas'
import type { CrudEntry } from '@jalwa/shared/uploads/UploadBatch'

import setRoomPreference from '../../domains/preferences/setRoomPreference.ts'
import parseData from '../parseData.ts'
import type { TableHandler, UploadContext } from '../UploadContext.ts'

const write = async (context: UploadContext, entry: CrudEntry, data: Record<string, unknown>) => {
  const parsed = parseData(RoomPreferencePutSchema, data)
  await setRoomPreference(
    context.trx,
    context.actor,
    {
      id: entry.id,
      roomId: parsed.room_id,
      updatedAt: parsed.updated_at,
      changes: {
        pinned: parsed.pinned,
        notificationLevel: parsed.notification_level,
        mutedUntil: parsed.muted_until,
        hidden: parsed.hidden,
        markedUnread: parsed.marked_unread,
        unreadFromSeq: parsed.unread_from_seq,
      },
    },
    { via: 'upload' },
  )
}

const roomPreferenceHandler: TableHandler = {
  put: (context, entry) => write(context, entry, entry.data ?? {}),

  patch: async (context, entry) => {
    const row = await context.trx
      .selectFrom('sync.room_preference')
      .select('room_id')
      .where('id', '=', entry.id)
      .where('user_id', '=', context.actor.userId)
      .executeTakeFirst()

    await write(context, entry, { room_id: row?.room_id, ...entry.data })
  },
}

export default roomPreferenceHandler
