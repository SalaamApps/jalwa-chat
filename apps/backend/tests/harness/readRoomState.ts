import type { Kysely } from 'kysely'

import type { Database } from '../../src/database/types.ts'

/**
 * Reads everything the membership projections wrote for a room, sorted, so a test can compare two states or assert
 * on one without caring about row order or generated ids.
 */
const readRoomState = async (db: Kysely<Database>, roomId: string) => {
  const [members, readers, userRooms] = await Promise.all([
    db
      .selectFrom('sync.room_member')
      .select(['user_id', 'role', 'runs_workspace', 'name', 'left_at'])
      .where('room_id', '=', roomId)
      .orderBy('user_id')
      .execute(),
    db.selectFrom('sync.room_reader').select('user_id').where('room_id', '=', roomId).orderBy('user_id').execute(),
    db
      .selectFrom('sync.user_room')
      .select(['user_id', 'joined', 'name'])
      .where('room_id', '=', roomId)
      .orderBy('user_id')
      .execute(),
  ])

  return {
    activeMemberIds: members.filter((member) => !member.left_at).map((member) => member.user_id),
    leftMemberIds: members.filter((member) => member.left_at).map((member) => member.user_id),
    members,
    readerIds: readers.map((reader) => reader.user_id),
    userRooms,
  }
}

export default readRoomState
