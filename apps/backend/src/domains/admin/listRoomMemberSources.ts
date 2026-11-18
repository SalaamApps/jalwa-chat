import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import findRoomTargetOrFail from '../rooms/findRoomTargetOrFail.ts'

/**
 * Why each person is in a room: every source, with who added it and when, and the linked account behind a linked
 * source. For the admins who can change who is in it.
 */
const listRoomMemberSources = async (db: DatabaseExecutor, actor: Actor, { roomId }: { roomId: string }) => {
  const { target } = await findRoomTargetOrFail(db, roomId)
  if (!can(actor, 'room.add_member', target)) throw new ForbiddenError()

  return db
    .selectFrom('app.room_member_source')
    .select([
      'user_id',
      'source',
      'role',
      'linked_user_id',
      'label_id',
      'from_period_id',
      'created_by_user_id',
      'created_at',
    ])
    .where('room_id', '=', roomId)
    .orderBy('user_id')
    .orderBy('source')
    .execute()
}

export default listRoomMemberSources
