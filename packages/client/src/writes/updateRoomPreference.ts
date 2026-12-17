import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { NotificationLevel } from '@jalwa/shared/preferences'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'
import upsert from './_upsert.ts'

export type UpdateRoomPreferencePayload = {
  isPinned?: boolean
  isHidden?: boolean
  isMarkedUnread?: boolean
  // The message it is marked unread from, so it opens there; null for the room as a whole
  unreadFromSeq?: number | null
  // Null follows the person's default
  notificationLevel?: NotificationLevel | null
  mutedUntil?: string | null
}

const toFlag = (value: boolean | undefined) => (value === undefined ? undefined : Number(value))

// Changes the person's own settings for a room. What the payload leaves out stays as it is.
const updateRoomPreference = async (
  db: Kysely<Database>,
  { userId, roomId }: { userId: string; roomId: string },
  payload: UpdateRoomPreferencePayload,
) => {
  const changes = {
    pinned: toFlag(payload.isPinned),
    hidden: toFlag(payload.isHidden),
    marked_unread: toFlag(payload.isMarkedUnread),
    unread_from_seq: payload.unreadFromSeq,
    notification_level: payload.notificationLevel,
    muted_until: payload.mutedUntil,
  }
  await db.transaction().execute((trx) =>
    upsert(trx, 'room_preference', makeKeyedId('room_preference', userId, roomId), {
      user_id: userId,
      room_id: roomId,
      // A key left undefined is no column at all, so it keeps its value
      ...Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)),
      updated_at: new Date().toISOString(),
    }),
  )
}

export default updateRoomPreference
