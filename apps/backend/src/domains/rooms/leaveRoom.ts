import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import assertCan from '../../permissions/assertCan.ts'
import assertRemovableAlone, { PERSONAL_SOURCES } from './assertRemovableAlone.ts'
import findRoomTargetOrFail from './findRoomTargetOrFail.ts'
import revokeRoomAccess from './revokeRoomAccess.ts'

// Takes the actor out of a room they were added to. A room they are in through a label or the workspace keeps them.
const leaveRoom = async (trx: Transaction<Database>, actor: Actor, { roomId }: { roomId: string }) => {
  const { target } = await findRoomTargetOrFail(trx, roomId)
  assertCan(actor, 'room.leave', target)
  await assertRemovableAlone(trx, { roomId, userId: actor.userId })

  for (const source of PERSONAL_SOURCES) {
    await revokeRoomAccess(trx, { roomId, userIds: [actor.userId], source })
  }
}

export default leaveRoom
