import type { Actor } from '@jalwa/shared/permissions/Actor'
import { WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import isUniqueViolation from '../../database/isUniqueViolation.ts'
import type { Database } from '../../database/types.ts'
import CannotRunWorkspaceError from '../../errors/CannotRunWorkspaceError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import RoleNameTakenError from '../../errors/RoleNameTakenError.ts'
import enqueue from '../../jobs/enqueue.ts'
import refreshRoleHoldersJob from '../../jobs/kinds/refreshRoleHoldersJob.ts'
import assertCan from '../../permissions/assertCan.ts'
import projectPendingInvites from '../members/projectPendingInvites.ts'
import projectWorkspaceRoles from '../projections/projectWorkspaceRoles.ts'
import type { RoleInput } from './createRole.ts'

/**
 * Renames a role, or changes what it allows and whom it reaches, built-in or not. What everyone who has it may do
 * changes at once; what they read and run is brought in step in a job, as that can be thousands of people. A linked
 * account can't read every room, so a role one has can't start to. Waiting invites show the new name.
 *
 * Managed accounts with the role keep their passwords, unlike when one is given a role that does more: only owners
 * change roles, and they can reset any of them.
 */
const updateRole = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, roleId, name, actions, reach }: RoleInput & { organisationId: string; roleId: string },
) => {
  assertCan(actor, 'role.manage', { type: 'organisation', organisationId })

  const before = await trx
    .selectFrom('app.role')
    .select(['name', 'actions', 'reach'])
    .where('id', '=', roleId)
    .where('organisation_id', '=', organisationId)
    .where('deleted_at', 'is', null)
    .forUpdate()
    .executeTakeFirst()
  if (!before) throw new NotFoundError('role')

  const readsAll = actions.includes('room.read_all')
  if (readsAll && !before.actions.includes('room.read_all')) {
    // Held, so nobody with the role is linked to another account until the change commits
    const holders = await trx
      .selectFrom('sync.workspace_member')
      .select('linked_to_user_id')
      .where('role_id', '=', roleId)
      .orderBy('id')
      .forUpdate()
      .execute()
    if (holders.some((holder) => holder.linked_to_user_id)) {
      throw new CannotRunWorkspaceError(
        'An account someone else looks after has this role, so it can’t read every room. Give it another role first.',
      )
    }
  }

  const role = await trx
    .updateTable('app.role')
    .set({ name, actions, reach, updated_at: new Date() })
    .where('id', '=', roleId)
    .returning(['id', 'name', 'built_in', 'actions', 'reach'])
    .executeTakeFirstOrThrow()
    .catch((error: unknown) => {
      if (isUniqueViolation(error, 'role_name_unique')) throw new RoleNameTakenError()
      throw error
    })

  // The role column is for the version from before roles were given names, as on a new invite
  if (name !== before.name || readsAll !== before.actions.includes('room.read_all')) {
    const invites = await trx
      .updateTable('app.invite')
      .set({ role: readsAll ? WorkspaceRole.admin : WorkspaceRole.member })
      .where('role_id', '=', roleId)
      .where('accepted_at', 'is', null)
      .where('revoked_at', 'is', null)
      .where('expires_at', '>', new Date())
      .returning('email')
      .execute()
    for (const email of new Set(invites.map((invite) => invite.email))) await projectPendingInvites(trx, email)
  }

  const isChanged = reach !== before.reach || actions.toSorted().join() !== before.actions.toSorted().join()
  if (isChanged) {
    // What the holders may do changes now, as the backend checks it from their memberships; what they read and run
    // follows in the job
    await projectWorkspaceRoles(trx, { organisationId, roleId })
    await enqueue(trx, refreshRoleHoldersJob, { roleId }, { key: `refresh_role_holders:${roleId}` })
  }

  await recordAuditEvent(trx, {
    organisationId,
    actorUserId: actor.userId,
    action: 'role.update',
    subjectType: 'role',
    subjectId: roleId,
    details: { actions, reach },
  })

  return role
}

export default updateRole
