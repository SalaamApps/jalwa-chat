import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { DigestFrequency, NotificationLevel } from '@jalwa/shared/preferences'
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
}

// Sets the person's preferences, which sync to their other devices
const updatePreferences = async (db: Kysely<Database>, userId: string, payload: UpdatePreferencesPayload) => {
  const toJsonOrNull = (values: string[]) => (values.length > 0 ? JSON.stringify(values) : null)
  await db.transaction().execute((trx) =>
    upsert(trx, 'user_preference', makeKeyedId('user_preference', userId), {
      user_id: userId,
      default_notification_level: payload.defaultNotificationLevel,
      digest: payload.digest,
      quiet_hours_start: payload.quietHoursStart,
      quiet_hours_end: payload.quietHoursEnd,
      language: payload.language,
      quick_reactions: toJsonOrNull(payload.quickReactions),
      grouping_group_ids: toJsonOrNull(payload.groupingGroupIds),
      updated_at: new Date().toISOString(),
    }),
  )
}

export default updatePreferences
