import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import isSingleEmoji from '@jalwa/shared/isSingleEmoji'
import { QUICK_REACTIONS_MAX } from '@jalwa/shared/limits'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { DigestFrequency, NotificationLevel, RoomSort, SavedSort, TaskSort } from '@jalwa/shared/preferences'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import InvalidEmojiError from '../../errors/InvalidEmojiError.ts'
import InvalidIdError from '../../errors/InvalidIdError.ts'
import ValidationError from '../../errors/ValidationError.ts'
import capClientTime from '../messages/capClientTime.ts'

const LOCAL_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

export type UserPreferenceChanges = {
  defaultNotificationLevel?: NotificationLevel
  digest?: DigestFrequency
  quietHoursStart?: string | null
  quietHoursEnd?: string | null
  language?: string | null
  quickReactions?: string[] | null
  // Label groups and labels are only the person's own choice of arrangement, so they need no check of access
  groupingGroupIds?: string[] | null
  chipLabelIds?: string[] | null
  roomSort?: RoomSort | null
  savedSort?: SavedSort | null
  taskSort?: TaskSort | null
}

type SetUserPreference = {
  id: string
  changes: UserPreferenceChanges
  updatedAt: Date
}

/**
 * Changes a person's own settings. The later change wins, as for room preferences. Quick reactions are up to six
 * emoji in the person's order. Quiet hours are local times as HH:MM, both set or both empty.
 */
const setUserPreference = async (
  trx: Transaction<Database>,
  actor: Actor,
  { id, changes, updatedAt }: SetUserPreference,
) => {
  if (id !== makeKeyedId('user_preference', actor.userId)) throw new InvalidIdError()

  for (const time of [changes.quietHoursStart, changes.quietHoursEnd]) {
    if (time && !LOCAL_TIME_PATTERN.test(time)) {
      throw new ValidationError([{ path: 'quietHours', message: 'Quiet hours are times such as 22:00.' }])
    }
  }

  if (changes.quickReactions) {
    if (changes.quickReactions.length > QUICK_REACTIONS_MAX) throw new InvalidEmojiError()
    if (!changes.quickReactions.every(isSingleEmoji)) throw new InvalidEmojiError()
  }

  const values = {
    ...(changes.defaultNotificationLevel !== undefined
      ? { default_notification_level: changes.defaultNotificationLevel }
      : {}),
    ...(changes.digest !== undefined ? { digest: changes.digest } : {}),
    ...(changes.quietHoursStart !== undefined ? { quiet_hours_start: changes.quietHoursStart } : {}),
    ...(changes.quietHoursEnd !== undefined ? { quiet_hours_end: changes.quietHoursEnd } : {}),
    ...(changes.language !== undefined ? { language: changes.language } : {}),
    ...(changes.quickReactions !== undefined
      ? {
          quick_reactions:
            changes.quickReactions === null ? null : JSON.stringify([...new Set(changes.quickReactions)]),
        }
      : {}),
    ...(changes.groupingGroupIds !== undefined
      ? { grouping_group_ids: changes.groupingGroupIds === null ? null : JSON.stringify(changes.groupingGroupIds) }
      : {}),
    ...(changes.chipLabelIds !== undefined
      ? { chip_label_ids: changes.chipLabelIds === null ? null : JSON.stringify(changes.chipLabelIds) }
      : {}),
    ...(changes.roomSort !== undefined ? { room_sort: changes.roomSort } : {}),
    ...(changes.savedSort !== undefined ? { saved_sort: changes.savedSort } : {}),
    ...(changes.taskSort !== undefined ? { task_sort: changes.taskSort } : {}),
    updated_at: capClientTime(updatedAt, new Date()),
  }

  await trx
    .insertInto('sync.user_preference')
    .values({ id, user_id: actor.userId, ...values })
    .onConflict((conflict) =>
      conflict.column('id').doUpdateSet(values).where('sync.user_preference.updated_at', '<', values.updated_at),
    )
    .execute()
}

export default setUserPreference
