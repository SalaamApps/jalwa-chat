import type { Actor } from '@jalwa/shared/permissions/Actor'
import { RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import assertCan from '../../permissions/assertCan.ts'
import assertCanAddPeople from './assertCanAddPeople.ts'
import findRoomTargetOrFail from './findRoomTargetOrFail.ts'
import grantRoomAccess from './grantRoomAccess.ts'

type AddRoomMembers = {
  roomId: string
  userIds: string[]
}

// Adds people already in the workspace to a room, as members who read it in full
const addRoomMembers = async (trx: Transaction<Database>, actor: Actor, { roomId, userIds }: AddRoomMembers) => {
  const { room, target } = await findRoomTargetOrFail(trx, roomId)
  assertCan(actor, 'room.add_member', target)
  await assertCanAddPeople(trx, actor, {
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
    userIds,
  })

  await grantRoomAccess(trx, { roomId, userIds, source: RoomMemberSource.direct, grantedByUserId: actor.userId })

  for (const userId of userIds) {
    await recordAuditEvent(trx, {
      organisationId: room.organisation_id,
      workspaceId: room.workspace_id,
      actorUserId: actor.userId,
      action: 'room.add_member',
      subjectType: 'user',
      subjectId: userId,
      details: { roomId },
    })
  }
}

export default addRoomMembers
