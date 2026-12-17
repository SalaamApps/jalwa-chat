import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'

/**
 * Turns Message the admins on or off for a workspace's members. Off, nobody starts a new conversation with the admins;
 * those already started stay, so the admins can still answer them. Copied onto every membership, which the apps read.
 */
const setWorkspaceSupport = async (
  trx: Transaction<Database>,
  actor: Actor,
  { workspaceId, enabled }: { workspaceId: string; enabled: boolean },
) => {
  const workspace = await trx
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  assertCan(actor, 'workspace.edit', { type: 'workspace', organisationId: workspace.organisation_id, workspaceId })

  await trx
    .updateTable('app.workspace')
    .set({ support_enabled: enabled, updated_at: new Date() })
    .where('id', '=', workspaceId)
    .execute()
  await trx
    .updateTable('sync.workspace_member')
    .set({ support_enabled: enabled })
    .where('workspace_id', '=', workspaceId)
    .where('support_enabled', '!=', enabled)
    .execute()

  await recordAuditEvent(trx, {
    organisationId: workspace.organisation_id,
    workspaceId,
    actorUserId: actor.userId,
    action: 'workspace.set_support',
    subjectType: 'workspace',
    subjectId: workspaceId,
    details: { enabled },
  })
}

export default setWorkspaceSupport
