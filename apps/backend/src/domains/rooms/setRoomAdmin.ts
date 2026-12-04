import type { Actor } from '@jalwa/shared/permissions/Actor'
import { RoomRole } from '@jalwa/shared/roles'
import { RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'
import findRoomTargetOrFail from './findRoomTargetOrFail.ts'
import lockMembers from './lockMembers.ts'
import lockRoom from './lockRoom.ts'
import reconcileRoomMembers from './reconcileRoomMembers.ts'

type SetRoomAdmin = {
  roomId: string
  userId: string
  admin: boolean
}

/**
 * Makes a member a room admin, or makes an admin a member again. The role sits on a direct source, so a room admin
 * reads the room in full and stays in it if the label that brought them in is taken away.
 */
const setRoomAdmin = async (trx: Transaction<Database>, actor: Actor, { roomId, userId, admin }: SetRoomAdmin) => {
  const { room: unlockedRoom, target } = await findRoomTargetOrFail(trx, roomId)
  assertCan(actor, 'room.set_admin', target)

  // Writes a source as a grant does, so it waits for a removal of the same person the same way
  await lockMembers(trx, {
    organisationId: unlockedRoom.organisation_id,
    workspaceId: unlockedRoom.workspace_id,
    userIds: [userId],
  })
  const room = await lockRoom(trx, roomId)

  const member = await trx
    .selectFrom('sync.room_member')
    .select('id')
    .where('room_id', '=', roomId)
    .where('user_id', '=', userId)
    .where('left_at', 'is', null)
    .executeTakeFirst()
  if (!member) throw new NotFoundError('member')

  const role = admin ? RoomRole.admin : RoomRole.member

  await trx
    .insertInto('app.room_member_source')
    .values({
      room_id: roomId,
      user_id: userId,
      source: RoomMemberSource.direct,
      role,
      created_by_user_id: actor.userId,
    })
    // A room admin reads the room in full, so the private threads they get never belong to a task they cannot see
    .onConflict((conflict) =>
      conflict
        .columns(['room_id', 'user_id', 'source', 'linked_user_id', 'label_id'])
        .doUpdateSet(admin ? { role, from_period_id: null } : { role }),
    )
    .execute()

  await reconcileRoomMembers(trx, room, { userIds: [userId] })

  // Nobody hides an admin of a room they are in, so members who hid them before see them again
  if (admin) {
    await trx
      .deleteFrom('sync.hidden_person')
      .where('hidden_user_id', '=', userId)
      .where('user_id', 'in', (eb) =>
        eb.selectFrom('sync.room_member').select('user_id').where('room_id', '=', roomId).where('left_at', 'is', null),
      )
      .execute()
  }

  await recordAuditEvent(trx, {
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
    actorUserId: actor.userId,
    action: admin ? 'room.add_admin' : 'room.remove_admin',
    subjectType: 'user',
    subjectId: userId,
    details: { roomId },
  })
}

export default setRoomAdmin
