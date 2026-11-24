import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { NotificationLevel } from '@jalwa/shared/preferences'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

// The person's own settings for a room, none until they change one
const selectRoomPreference = (db: Kysely<Database>, { userId, roomId }: { userId: string; roomId: string }) =>
  db
    .selectFrom('room_preference')
    .selectAll()
    .where('id', '=', makeKeyedId('room_preference', userId, roomId))
    .$narrowType<{ notification_level: NotificationLevel | null }>()

export default selectRoomPreference
