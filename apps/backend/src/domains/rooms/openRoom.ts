import type { Actor } from '@jalwa/shared/permissions/Actor'
import { sql, type Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import assertCan from '../../permissions/assertCan.ts'
import projectRoomReaders from '../projections/projectRoomReaders.ts'
import projectTaskAccess from '../projections/projectTaskAccess.ts'
import findRoomTargetOrFail from './findRoomTargetOrFail.ts'

/**
 * Brings a room an admin has not joined onto their devices, in a workspace that limits what admins hold, by giving them
 * a reader row for it until 14 days after they last opened it. Only an admin of the room's workspace may, so a member
 * added from when they joined cannot use it to read earlier periods. Elsewhere it changes nothing: their devices hold
 * every room already, and a member reads their own rooms.
 */
const openRoom = async (trx: Transaction<Database>, actor: Actor, { roomId }: { roomId: string }) => {
  const { room, target } = await findRoomTargetOrFail(trx, roomId)
  assertCan(actor, 'room.read_all', target)

  const workspace = await trx
    .selectFrom('app.workspace')
    .select('admins_hold_all')
    .where('id', '=', room.workspace_id)
    .executeTakeFirstOrThrow()
  if (workspace.admins_hold_all || actor.rooms.has(roomId)) return

  await trx
    .insertInto('app.room_opened')
    .values({ user_id: actor.userId, room_id: roomId })
    .onConflict((conflict) => conflict.columns(['user_id', 'room_id']).doUpdateSet({ last_opened_at: sql`now()` }))
    .execute()
  await projectRoomReaders(trx, { roomId, userIds: [actor.userId] })
  await projectTaskAccess(trx, { roomId, userIds: [actor.userId] })
}

export default openRoom
