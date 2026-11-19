import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'

export type UpdateWorkspacePayload = {
  workspaceId: string
  name?: string
}

/**
 * Changes a workspace itself. Owners only. Its name is copied onto pending invites, so they change with it. Apps read
 * names from /me, so other people see a new name the next time their app loads it.
 */
const updateWorkspace = async (
  trx: Transaction<Database>,
  actor: Actor,
  { workspaceId, name }: UpdateWorkspacePayload,
) => {
  const workspace = await trx
    .selectFrom('app.workspace')
    .selectAll()
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  assertCan(actor, 'workspace.manage', { type: 'organisation', organisationId: workspace.organisation_id })

  if (name === undefined) return workspace

  const updated = await trx
    .updateTable('app.workspace')
    .set({ name, updated_at: new Date() })
    .where('id', '=', workspaceId)
    .returningAll()
    .executeTakeFirstOrThrow()

  await trx
    .updateTable('sync.pending_invite')
    .set({ workspace_name: name })
    .where('workspace_id', '=', workspaceId)
    .execute()

  await recordAuditEvent(trx, {
    organisationId: workspace.organisation_id,
    workspaceId,
    actorUserId: actor.userId,
    action: 'workspace.update',
    subjectType: 'workspace',
    subjectId: workspaceId,
    details: { name },
  })

  return updated
}

export default updateWorkspace
