import type { RoomAudience, RoomKind, RoomPostPermission } from '@jalwa/shared/rooms'
import type { InferResult, Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// One of the person's rooms, with its settings
const selectRoom = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db.selectFrom('user_room').selectAll().where('room_id', '=', roomId).$narrowType<{
    room_id: NotNull
    workspace_id: NotNull
    organisation_id: NotNull
    kind: RoomKind
    name: NotNull
    post_permission: RoomPostPermission
    audience: RoomAudience
  }>()

export type RoomRow = InferResult<ReturnType<typeof selectRoom>>[number]

export default selectRoom
