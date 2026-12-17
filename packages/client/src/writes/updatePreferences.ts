import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import {
  DigestFrequency,
  NotificationLevel,
  type RoomSort,
  type SavedSort,
  type TaskSort,
} from '@jalwa/shared/preferences'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'
import upsert from './_upsert.ts'

export type UpdatePreferencesPayload = {
  defaultNotificationLevel: NotificationLevel
  digest: DigestFrequency
  quietHoursStart: string | null
  quietHoursEnd: string | null
  language: string | null
  // Empty uses the app's own
  quickReactions: string[]
  // The label groups the room list groups by. Empty follows the workspace's default.
  groupingGroupIds: string[]
  roomSort: RoomSort
  savedSort: SavedSort
  taskSort: TaskSort
}

/**
 * Changes the person's preferences, which sync to their other devices. Only the fields given change: the rest are read
 * from the row in the same transaction, so two quick changes never undo each other. A person with no row yet gets
 * every message, no digest and no quiet hours.
 */
const updatePreferences = async (db: Kysely<Database>, userId: string, change: Partial<UpdatePreferencesPayload>) => {
  const toJsonOrNull = (values: string[]) => (values.length > 0 ? JSON.stringify(values) : null)
  const id = makeKeyedId('user_preference', userId)
  await db.transaction().execute(async (trx) => {
    const current = await trx.selectFrom('user_preference').selectAll().where('id', '=', id).executeTakeFirst()
    await upsert(trx, 'user_preference', id, {
      user_id: userId,
      default_notification_level:
        change.defaultNotificationLevel ?? current?.default_notification_level ?? NotificationLevel.all,
      digest: change.digest ?? current?.digest ?? DigestFrequency.off,
      quiet_hours_start:
        change.quietHoursStart === undefined ? (current?.quiet_hours_start ?? null) : change.quietHoursStart,
      quiet_hours_end: change.quietHoursEnd === undefined ? (current?.quiet_hours_end ?? null) : change.quietHoursEnd,
      language: change.language === undefined ? (current?.language ?? null) : change.language,
      quick_reactions: change.quickReactions ? toJsonOrNull(change.quickReactions) : (current?.quick_reactions ?? null),
      grouping_group_ids: change.groupingGroupIds
        ? toJsonOrNull(change.groupingGroupIds)
        : (current?.grouping_group_ids ?? null),
      room_sort: change.roomSort ?? current?.room_sort ?? null,
      saved_sort: change.savedSort ?? current?.saved_sort ?? null,
      task_sort: change.taskSort ?? current?.task_sort ?? null,
      updated_at: new Date().toISOString(),
    })
  })
}

export default updatePreferences
