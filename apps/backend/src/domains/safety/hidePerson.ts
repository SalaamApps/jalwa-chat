import { getRoomRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import CannotHideAdminError from '../../errors/CannotHideAdminError.ts'
import InvalidIdError from '../../errors/InvalidIdError.ts'
import ValidationError from '../../errors/ValidationError.ts'
import membershipAllows from '../../permissions/membershipAllows.ts'

/**
 * Hides a person for the actor: their name and messages show as "Hidden person", and nothing they post notifies the
 * actor. They are not told, and admins cannot see it. Nobody can hide an admin of a workspace or room they are in,
 * so tasks and announcements still reach everyone.
 */
const hidePerson = async (
  trx: Transaction<Database>,
  actor: Actor,
  { id, hiddenUserId }: { id: string; hiddenUserId: string },
) => {
  if (id !== makeKeyedId('hidden_person', actor.userId, hiddenUserId)) throw new InvalidIdError()
  if (hiddenUserId === actor.userId) {
    throw new ValidationError([{ path: 'hiddenUserId', message: 'You cannot hide yourself.' }])
  }

  const actorWorkspaceIds = [...actor.workspaces.keys()]
  const actorRoomIds = [...actor.rooms.keys()]

  const runsSharedWorkspace =
    actorWorkspaceIds.length > 0 &&
    (await trx
      .selectFrom('sync.workspace_member')
      .select('id')
      .where('user_id', '=', hiddenUserId)
      .where('workspace_id', 'in', actorWorkspaceIds)
      .where(membershipAllows('role_actions', 'room.read_all'))
      .executeTakeFirst())

  const runsSharedRoom =
    actorRoomIds.length > 0 &&
    (await trx
      .selectFrom('sync.room_member')
      .select('id')
      .where('user_id', '=', hiddenUserId)
      .where('room_id', 'in', actorRoomIds)
      .where('left_at', 'is', null)
      .where('role', 'in', getRoomRolesAllowing('room.set_admin'))
      .executeTakeFirst())

  if (runsSharedWorkspace || runsSharedRoom) throw new CannotHideAdminError()

  await trx
    .insertInto('sync.hidden_person')
    .values({ id, user_id: actor.userId, hidden_user_id: hiddenUserId })
    .onConflict((conflict) => conflict.column('id').doNothing())
    .execute()
}

export default hidePerson
