import { MemberStatus, OrganisationRole, type WorkspaceRole } from '@jalwa/shared/roles'
import { RoomAudience, RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import AlreadyMemberError from '../../errors/AlreadyMemberError.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import grantRoomAccess from '../rooms/grantRoomAccess.ts'
import refreshWorkspaceAccess from '../workspaces/refreshWorkspaceAccess.ts'

type JoinWorkspace = {
  organisationId: string
  workspaceId: string
  userId: string
  role: WorkspaceRole
  expiresAt: Date | null
  roomIds: string[]
  addedByUserId: string | null
}

/**
 * Puts a person in a workspace: their organisation membership if this is their first workspace there, their
 * workspace membership, every room for the whole workspace, and the rooms they were given. Every way into a
 * workspace calls this.
 */
const joinWorkspace = async (
  trx: Transaction<Database>,
  { organisationId, workspaceId, userId, role, expiresAt, roomIds, addedByUserId }: JoinWorkspace,
) => {
  await trx
    .insertInto('sync.organisation_member')
    .values({ organisation_id: organisationId, user_id: userId, role: OrganisationRole.member })
    .onConflict((conflict) => conflict.columns(['organisation_id', 'user_id']).doNothing())
    .execute()

  const organisationMember = await trx
    .selectFrom('sync.organisation_member')
    .select('status')
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    .executeTakeFirstOrThrow()
  if (organisationMember.status !== MemberStatus.active) throw new ForbiddenError()

  const inserted = await trx
    .insertInto('sync.workspace_member')
    .values({
      workspace_id: workspaceId,
      organisation_id: organisationId,
      user_id: userId,
      role,
      expires_at: expiresAt,
    })
    .onConflict((conflict) => conflict.columns(['workspace_id', 'user_id']).doNothing())
    .executeTakeFirst()
  if (inserted.numInsertedOrUpdatedRows === 0n) throw new AlreadyMemberError()

  await refreshWorkspaceAccess(trx, { workspaceId, userIds: [userId] })

  const workspaceRooms = await trx
    .selectFrom('app.room')
    .select('id')
    .where('workspace_id', '=', workspaceId)
    .where('audience', '=', RoomAudience.workspace)
    .where('deleted_at', 'is', null)
    .orderBy('id')
    .execute()

  for (const room of workspaceRooms) {
    await grantRoomAccess(trx, {
      roomId: room.id,
      userIds: [userId],
      source: RoomMemberSource.workspace,
      grantedByUserId: addedByUserId,
    })
  }

  for (const roomId of roomIds.toSorted()) {
    await grantRoomAccess(trx, {
      roomId,
      userIds: [userId],
      source: RoomMemberSource.direct,
      grantedByUserId: addedByUserId,
    })
  }
}

export default joinWorkspace
