import type { Actor } from '@jalwa/shared/permissions/Actor'
import { getWorkspaceRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import type { WorkspaceRole } from '@jalwa/shared/roles'
import { RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import CannotChangeOwnerRoleError from '../../errors/CannotChangeOwnerRoleError.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'
import lockRoom from '../rooms/lockRoom.ts'
import reconcileRoomMembers from '../rooms/reconcileRoomMembers.ts'
import refreshWorkspaceAccess from '../workspaces/refreshWorkspaceAccess.ts'
import assertCanRunWorkspace from './assertCanRunWorkspace.ts'

type SetWorkspaceRole = {
  workspaceId: string
  userId: string
  role: WorkspaceRole
}

/**
 * Makes a member of a workspace an admin, or an admin a member again. Nobody changes their own role. Owners are admins
 * of every workspace, so theirs can't change here, and every workspace always has an admin.
 *
 * Someone who stops being an admin keeps the rooms they joined. They leave those they only wrote in as an admin, such
 * as other people's private conversations with the admins.
 */
const setWorkspaceRole = async (
  trx: Transaction<Database>,
  actor: Actor,
  { workspaceId, userId, role }: SetWorkspaceRole,
) => {
  const member = await trx
    .selectFrom('sync.workspace_member')
    .select(['organisation_id', 'role', 'via_ownership'])
    .where('workspace_id', '=', workspaceId)
    .where('user_id', '=', userId)
    .forUpdate()
    .executeTakeFirst()
  if (!member) throw new NotFoundError('member')

  const organisationId = member.organisation_id
  assertCan(actor, 'member.set_role', { type: 'workspace', organisationId, workspaceId })
  if (userId === actor.userId) throw new ForbiddenError()
  if (member.via_ownership) throw new CannotChangeOwnerRoleError()

  const runsWorkspace = getWorkspaceRolesAllowing('room.read_all').includes(role)
  if (runsWorkspace) await assertCanRunWorkspace(trx, { organisationId, userId, workspaceId })

  const updated = await trx
    .updateTable('sync.workspace_member')
    .set({ role, updated_at: new Date() })
    .where('workspace_id', '=', workspaceId)
    .where('user_id', '=', userId)
    .where('role', '!=', role)
    .executeTakeFirst()
  if (updated.numUpdatedRows === 0n) return

  if (!runsWorkspace) {
    const left = await trx
      .deleteFrom('app.room_member_source')
      .where('user_id', '=', userId)
      .where('source', '=', RoomMemberSource.posted)
      .where('room_id', 'in', (eb) => eb.selectFrom('app.room').select('id').where('workspace_id', '=', workspaceId))
      .returning('room_id')
      .execute()

    // In order of id, so two of these running at once never wait on each other in a circle
    for (const roomId of left.map((source) => source.room_id).toSorted()) {
      const room = await lockRoom(trx, roomId)
      await reconcileRoomMembers(trx, room, { userIds: [userId] })
    }
  }
  await refreshWorkspaceAccess(trx, { workspaceId, userIds: [userId] })

  await recordAuditEvent(trx, {
    organisationId,
    workspaceId,
    actorUserId: actor.userId,
    action: 'member.set_role',
    subjectType: 'user',
    subjectId: userId,
    details: { from: member.role, to: role },
  })
}

export default setWorkspaceRole
