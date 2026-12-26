import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import RoleInUseError from '../../errors/RoleInUseError.ts'
import assertCan from '../../permissions/assertCan.ts'

/**
 * Deletes one of the organisation's own roles. The built-ins stay. A role someone has, or a waiting invite gives,
 * stays until they have another. Giving a role holds it, so it can't be given while it is being deleted.
 */
const deleteRole = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, roleId }: { organisationId: string; roleId: string },
) => {
  assertCan(actor, 'role.manage', { type: 'organisation', organisationId })

  const role = await trx
    .selectFrom('app.role')
    .select('built_in')
    .where('id', '=', roleId)
    .where('organisation_id', '=', organisationId)
    .where('deleted_at', 'is', null)
    .forUpdate()
    .executeTakeFirst()
  if (!role) throw new NotFoundError('role')
  if (role.built_in) throw new ForbiddenError()

  // One statement, so an invite accepted meanwhile counts as the invite or as the member it made
  const deleted = await trx
    .updateTable('app.role')
    .set({ deleted_at: new Date() })
    .where('id', '=', roleId)
    .where((eb) =>
      eb.and([
        eb.not(eb.exists(eb.selectFrom('sync.workspace_member').select('user_id').where('role_id', '=', roleId))),
        eb.not(
          eb.exists(
            eb
              .selectFrom('app.invite')
              .select('id')
              .where('role_id', '=', roleId)
              .where('accepted_at', 'is', null)
              .where('revoked_at', 'is', null)
              .where('expires_at', '>', new Date()),
          ),
        ),
      ]),
    )
    .executeTakeFirst()
  if (deleted.numUpdatedRows === 0n) throw new RoleInUseError()

  await recordAuditEvent(trx, {
    organisationId,
    actorUserId: actor.userId,
    action: 'role.delete',
    subjectType: 'role',
    subjectId: roleId,
  })
}

export default deleteRole
