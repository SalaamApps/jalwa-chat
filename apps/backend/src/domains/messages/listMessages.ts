import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import findRoomTargetOrFail from '../rooms/findRoomTargetOrFail.ts'

type ListMessages = {
  roomId: string
  beforeSeq?: number
  limit: number
}

/**
 * Reads a page of a room's messages, newest first. The app reads messages from its own database, so this is for
 * clients without one, such as tools and tests.
 */
const listMessages = async (db: DatabaseExecutor, actor: Actor, { roomId, beforeSeq, limit }: ListMessages) => {
  const { target } = await findRoomTargetOrFail(db, roomId)
  if (!can(actor, 'room.read', target)) throw new ForbiddenError()

  // Someone added from when they joined reads only their history periods
  const periodIds = actor.rooms.get(roomId)?.periodIds

  return db
    .selectFrom('sync.message')
    .selectAll()
    .where('room_id', '=', roomId)
    .$if(beforeSeq !== undefined, (query) => query.where('seq', '<', beforeSeq ?? 0))
    .$if(Boolean(periodIds), (query) => query.where('room_period_id', 'in', [...(periodIds ?? [])]))
    .orderBy('seq', 'desc')
    .limit(limit)
    .execute()
}

export default listMessages
