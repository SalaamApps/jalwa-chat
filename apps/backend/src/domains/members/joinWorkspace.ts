import { BuiltInRole, MemberStatus, OrganisationRole, type WorkspaceRole } from '@jalwa/shared/roles'
import { RoomAudience, RoomHistory, RoomMemberSource } from '@jalwa/shared/rooms'
import { sql, type Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import AlreadyMemberError from '../../errors/AlreadyMemberError.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import syncPersonLabelRooms from '../labels/syncPersonLabelRooms.ts'
import builtInRoleId from '../roles/builtInRoleId.ts'
import grantRoomAccess from '../rooms/grantRoomAccess.ts'
import refreshWorkspaceAccess from '../workspaces/refreshWorkspaceAccess.ts'

type JoinWorkspace = {
  organisationId: string
  workspaceId: string
  userId: string
  // A built-in role, or one of the organisation's roles by id, which wins
  role: WorkspaceRole
  roleId?: string
  expiresAt: Date | null
  roomIds: string[]
  // Of the rooms above. Rooms for the whole workspace always come in full.
  roomHistory?: RoomHistory
  addedByUserId: string | null
}

/**
 * Puts a person in a workspace: their organisation membership if this is their first workspace there, their
 * workspace membership, every room for the whole workspace, and the rooms they were given. Every way into a
 * workspace calls this.
 */
const joinWorkspace = async (
  trx: Transaction<Database>,
  {
    organisationId,
    workspaceId,
    userId,
    role,
    roleId,
    expiresAt,
    roomIds,
    roomHistory = RoomHistory.full,
    addedByUserId,
  }: JoinWorkspace,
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
      // Brought in step with role_id by refreshWorkspaceAccess below
      role,
      role_id: roleId ?? builtInRoleId(organisationId, BuiltInRole[role]),
      expires_at: expiresAt,
      default_grouping: sql<string>`(SELECT default_grouping FROM app.workspace WHERE id = ${workspaceId})`,
      support_enabled: sql<boolean>`(SELECT support_enabled FROM app.workspace WHERE id = ${workspaceId})`,
    })
    .onConflict((conflict) => conflict.columns(['workspace_id', 'user_id']).doNothing())
    .executeTakeFirst()
  if (inserted.numInsertedOrUpdatedRows === 0n) throw new AlreadyMemberError()

  await refreshWorkspaceAccess(trx, { workspaceId, userIds: [userId] })

  const uniqueRoomIds = [...new Set(roomIds)]
  const rooms = await trx
    .selectFrom('app.room')
    .select(['id', 'audience'])
    .where('workspace_id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .where((eb) =>
      eb.or([
        eb('audience', '=', RoomAudience.workspace),
        ...(uniqueRoomIds.length > 0 ? [eb('id', 'in', uniqueRoomIds)] : []),
      ]),
    )
    .execute()

  const givenRoomIds = new Set(uniqueRoomIds)
  if (rooms.filter((room) => givenRoomIds.has(room.id)).length !== givenRoomIds.size) throw new NotFoundError('room')

  // One pass in order of room id, so this never waits in a circle with another transaction locking the same rooms
  const grants = rooms.flatMap((room) => [
    ...(room.audience === RoomAudience.workspace ? [{ roomId: room.id, source: RoomMemberSource.workspace }] : []),
    ...(givenRoomIds.has(room.id) ? [{ roomId: room.id, source: RoomMemberSource.direct, history: roomHistory }] : []),
  ])

  for (const grant of grants.toSorted((a, b) => a.roomId.localeCompare(b.roomId))) {
    await grantRoomAccess(trx, { ...grant, userIds: [userId], grantedByUserId: addedByUserId })
  }

  // Rooms the person's labels fill in this workspace
  await syncPersonLabelRooms(trx, { organisationId, userId, workspaceIds: [workspaceId] })
}

export default joinWorkspace
