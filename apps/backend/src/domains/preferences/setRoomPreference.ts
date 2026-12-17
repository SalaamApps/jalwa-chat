import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { NotificationLevel } from '@jalwa/shared/preferences'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import InvalidIdError from '../../errors/InvalidIdError.ts'
import assertCan from '../../permissions/assertCan.ts'
import capClientTime from '../messages/capClientTime.ts'
import findRoomTargetOrFail from '../rooms/findRoomTargetOrFail.ts'

export type RoomPreferenceChanges = {
  pinned?: boolean
  notificationLevel?: NotificationLevel | null
  mutedUntil?: Date | null
  hidden?: boolean
  markedUnread?: boolean
  unreadFromSeq?: number | null
}

type SetRoomPreference = {
  id: string
  roomId: string
  changes: RoomPreferenceChanges
  updatedAt: Date
}

/**
 * Changes a person's own settings for a room. The later change wins, by the device's time capped at when it arrived,
 * so a phone that was offline cannot undo a newer change from a tablet. Fields left out keep their value.
 */
const setRoomPreference = async (
  trx: Transaction<Database>,
  actor: Actor,
  { id, roomId, changes, updatedAt }: SetRoomPreference,
  options: CanOptions = {},
) => {
  if (id !== makeKeyedId('room_preference', actor.userId, roomId)) throw new InvalidIdError()

  const { target } = await findRoomTargetOrFail(trx, roomId)
  assertCan(actor, 'room.read', target, options)

  const values = {
    ...(changes.pinned !== undefined ? { pinned: changes.pinned } : {}),
    ...(changes.notificationLevel !== undefined ? { notification_level: changes.notificationLevel } : {}),
    ...(changes.mutedUntil !== undefined ? { muted_until: changes.mutedUntil } : {}),
    ...(changes.hidden !== undefined ? { hidden: changes.hidden } : {}),
    ...(changes.markedUnread !== undefined ? { marked_unread: changes.markedUnread } : {}),
    ...(changes.unreadFromSeq !== undefined ? { unread_from_seq: changes.unreadFromSeq } : {}),
    updated_at: capClientTime(updatedAt, new Date()),
  }

  await trx
    .insertInto('sync.room_preference')
    .values({ id, user_id: actor.userId, room_id: roomId, ...values })
    .onConflict((conflict) =>
      conflict.column('id').doUpdateSet(values).where('sync.room_preference.updated_at', '<', values.updated_at),
    )
    .execute()
}

export default setRoomPreference
