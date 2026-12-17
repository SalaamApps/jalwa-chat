import type { RoomRole } from '@jalwa/shared/roles'
import type { InferResult, Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// A room's members who have not left, by name
const selectRoomMembers = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db
    .selectFrom('room_member')
    .select([
      'room_id',
      'user_id',
      'name',
      'title',
      'role',
      'runs_workspace',
      'label_ids',
      'has_signed_in',
      'joined_at',
    ])
    .where('room_id', '=', roomId)
    .where('left_at', 'is', null)
    .orderBy('name')
    .$narrowType<{ room_id: NotNull; user_id: NotNull; role: RoomRole }>()

export type RoomMemberRow = InferResult<ReturnType<typeof selectRoomMembers>>[number]

export default selectRoomMembers
