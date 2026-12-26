import type { Actor } from '@jalwa/shared/permissions/Actor'
import mayGiveRole from '@jalwa/shared/permissions/mayGiveRole'
import reachesFurther from '@jalwa/shared/permissions/reachesFurther'
import type { WorkspaceRole } from '@jalwa/shared/roles'
import { RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import CannotChangeOwnerRoleError from '../../errors/CannotChangeOwnerRoleError.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertReachesPerson from '../../permissions/assertReachesPerson.ts'
import assertCan from '../../permissions/assertCan.ts'
import projectWorkspaceRoles from '../projections/projectWorkspaceRoles.ts'
import findGivableRole from '../roles/findGivableRole.ts'
import lockRoom from '../rooms/lockRoom.ts'
import reconcileRoomMembers from '../rooms/reconcileRoomMembers.ts'
import refreshWorkspaceAccess from '../workspaces/refreshWorkspaceAccess.ts'
import assertCanRunWorkspace from './assertCanRunWorkspace.ts'
import resetManagedPassword from './resetManagedPassword.ts'

type SetWorkspaceRole = {
  workspaceId: string
  userId: string
  // One of the organisation's roles, or the built-in an app from before roles were given names
  roleId?: string
  role?: WorkspaceRole
}

/**
 * Gives a member of a workspace another of the organisation's roles. Nobody changes their own role, and only to and
 * from roles whose every action their own role holds. Owners are admins of every workspace, so theirs can't change
 * here, and every workspace always has an admin.
 *
 * Someone whose new role doesn't read every room keeps the rooms they joined. They leave those they only wrote in as an
 * admin, such as other people's private conversations with the admins.
 *
 * Any admin of a workspace a managed account is in could have reset its password and know it, so a managed account
 * given a role that allows anything its old one didn't, or reaches further, gets a new password, and the actor has to manage accounts in
 * every workspace it is in. Returns the new slip then.
 */
const setWorkspaceRole = async (
  trx: Transaction<Database>,
  actor: Actor,
  { workspaceId, userId, roleId, role }: SetWorkspaceRole,
) => {
  const member = await trx
    .selectFrom('sync.workspace_member')
    .select(['organisation_id', 'role_id', 'role_actions', 'role_reach', 'via_ownership'])
    .where('workspace_id', '=', workspaceId)
    .where('user_id', '=', userId)
    .forUpdate()
    .executeTakeFirst()
  if (!member) throw new NotFoundError('member')

  const organisationId = member.organisation_id
  assertCan(actor, 'member.set_role', { type: 'workspace', organisationId, workspaceId })
  await assertReachesPerson(trx, actor, { organisationId, workspaceId, userId })
  if (userId === actor.userId) throw new ForbiddenError()
  if (member.via_ownership) throw new CannotChangeOwnerRoleError()
  if (!mayGiveRole(actor, workspaceId, { actions: member.role_actions, reach: member.role_reach })) {
    throw new ForbiddenError()
  }

  const newRole = await findGivableRole(trx, actor, { organisationId, workspaceId, roleId, role })
  const runsWorkspace = newRole.actions.includes('room.read_all')
  if (runsWorkspace) await assertCanRunWorkspace(trx, { organisationId, userId, workspaceId })

  const updated = await trx
    .updateTable('sync.workspace_member')
    .set({ role_id: newRole.id, updated_at: new Date() })
    .where('workspace_id', '=', workspaceId)
    .where('user_id', '=', userId)
    .where('role_id', '!=', newRole.id)
    .executeTakeFirst()
  if (updated.numUpdatedRows === 0n) return
  // Before the rooms are reconciled, which read what the membership allows
  await projectWorkspaceRoles(trx, { organisationId, workspaceId, userIds: [userId] })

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
    details: { fromRoleId: member.role_id, toRoleId: newRole.id, to: newRole.name },
  })

  const allowsMore =
    reachesFurther(newRole, { reach: member.role_reach }) ||
    newRole.actions.some((action) => !member.role_actions.includes(action))
  if (!allowsMore) return
  const organisationMember = await trx
    .selectFrom('sync.organisation_member')
    .select('managed')
    .where('organisation_id', '=', organisationId)
    .where('user_id', '=', userId)
    .executeTakeFirst()
  if (organisationMember?.managed) return resetManagedPassword(trx, actor, { organisationId, userId })
}

export default setWorkspaceRole
