import type { DigestFrequency, NotificationLevel } from '@jalwa/shared/preferences'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

// The person's preferences. The device holds their row only, and none until they first save them.
const selectPreferences = (db: Kysely<Database>) =>
  db
    .selectFrom('user_preference')
    .selectAll()
    .$narrowType<{ default_notification_level: NotificationLevel | null; digest: DigestFrequency | null }>()

export default selectPreferences
