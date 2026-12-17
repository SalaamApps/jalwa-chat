import type { RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import lockRoom from './lockRoom.ts'
import reconcileRoomMembers from './reconcileRoomMembers.ts'

type RevokeRoomAccess = {
  roomId: string
  userIds: string[]
  source: RoomMemberSource
  // For a label source, the label whose source goes
  labelId?: string
  // Writes no "left" line
  isQuiet?: boolean
}

/**
 * The one way out of a room. Removes one reason each person is in it, then reconciles. A person with another source
 * stays a member. Callers check permission first.
 */
const revokeRoomAccess = async (
  trx: Transaction<Database>,
  { roomId, userIds, source, labelId, isQuiet = false }: RevokeRoomAccess,
) => {
  const room = await lockRoom(trx, roomId)
  if (userIds.length === 0) return room

  await trx
    .deleteFrom('app.room_member_source')
    .where('room_id', '=', roomId)
    .where('user_id', 'in', userIds)
    .where('source', '=', source)
    .$if(labelId !== undefined, (query) => query.where('label_id', '=', labelId ?? ''))
    .execute()

  await reconcileRoomMembers(trx, room, { userIds, isQuiet })
  return room
}

export default revokeRoomAccess
