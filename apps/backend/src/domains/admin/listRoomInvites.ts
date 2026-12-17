import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import { RoomAudience, RoomKind } from '@jalwa/shared/rooms'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import findRoomTargetOrFail from '../rooms/findRoomTargetOrFail.ts'

/**
 * The pending invites that will bring someone into a room once accepted: those naming the room, those giving a label
 * that brings people into it, and in a workspace room every one. For the admins who send invites, as it shows emails.
 */
const listRoomInvites = async (db: DatabaseExecutor, actor: Actor, { roomId }: { roomId: string }) => {
  const { room } = await findRoomTargetOrFail(db, roomId)
  const workspaceTarget = {
    type: 'workspace' as const,
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
  }
  if (!can(actor, 'member.invite', workspaceTarget)) throw new ForbiddenError()
  if (room.kind === RoomKind.support) return []

  return (
    db
      .selectFrom('app.invite')
      .select(['id', 'email', 'created_at', 'expires_at'])
      .where('workspace_id', '=', room.workspace_id)
      .where('accepted_at', 'is', null)
      .where('revoked_at', 'is', null)
      .where('expires_at', '>', new Date())
      .$if(room.audience !== RoomAudience.workspace, (query) =>
        query.where((eb) =>
          eb.or([
            eb.exists(
              eb
                .selectFrom('app.invite_room')
                .select('room_id')
                .whereRef('invite_id', '=', 'app.invite.id')
                .where('room_id', '=', roomId),
            ),
            eb.exists(
              eb
                .selectFrom('app.invite_label')
                .innerJoin('app.room_person_label', 'app.room_person_label.label_id', 'app.invite_label.label_id')
                .select('app.invite_label.label_id')
                .whereRef('app.invite_label.invite_id', '=', 'app.invite.id')
                .where('app.room_person_label.room_id', '=', roomId),
            ),
          ]),
        ),
      )
      .orderBy('email')
      // shortcut: the first 500 by email, when a room's invites need paging past that
      .limit(500)
      .execute()
  )
}

export default listRoomInvites
