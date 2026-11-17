import type { Actor, Target } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import { RoomPostPermission } from '@jalwa/shared/rooms'

import type { Room } from '../../database/types.ts'
import assertCan from '../../permissions/assertCan.ts'

// In a broadcast room only admins post
const assertCanPost = (actor: Actor, room: Room, target: Target, options?: CanOptions) => {
  const action = room.post_permission === RoomPostPermission.admins ? 'message.post_in_broadcast' : 'message.post'
  assertCan(actor, action, target, options)
}

export default assertCanPost
