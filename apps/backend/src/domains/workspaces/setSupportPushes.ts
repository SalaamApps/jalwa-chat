import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import LastSupportAdminError from '../../errors/LastSupportAdminError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'

type SetSupportPushes = {
  workspaceId: string
  userId: string
  on: boolean
}

/**
 * Turns one admin's pushes about the workspace's support conversations on or off. Off, they still read and answer
 * every conversation in the inbox, and are only not told of new messages. One admin at least stays on, so nobody
 * writes to the admins unheard.
 */
const setSupportPushes = async (
  trx: Transaction<Database>,
  actor: Actor,
  { workspaceId, userId, on }: SetSupportPushes,
) => {
  const workspace = await trx
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    // Two admins turning off the last two at once would each see the other still on
    .forUpdate()
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  assertCan(actor, 'workspace.edit', { type: 'workspace', organisationId: workspace.organisation_id, workspaceId })

  if (on) {
    await trx
      .deleteFrom('app.support_push_off')
      .where('workspace_id', '=', workspaceId)
      .where('user_id', '=', userId)
      .execute()
  } else {
    const [admins, off] = await Promise.all([
      trx.selectFrom('sync.admin_workspace').select('user_id').where('workspace_id', '=', workspaceId).execute(),
      trx.selectFrom('app.support_push_off').select('user_id').where('workspace_id', '=', workspaceId).execute(),
    ])
    if (!admins.some((admin) => admin.user_id === userId)) throw new NotFoundError('admin')
    const offIds = new Set([...off.map((row) => row.user_id), userId])
    if (admins.every((admin) => offIds.has(admin.user_id))) throw new LastSupportAdminError()

    await trx
      .insertInto('app.support_push_off')
      .values({ workspace_id: workspaceId, user_id: userId })
      .onConflict((conflict) => conflict.columns(['workspace_id', 'user_id']).doNothing())
      .execute()
  }

  await recordAuditEvent(trx, {
    organisationId: workspace.organisation_id,
    workspaceId,
    actorUserId: actor.userId,
    action: on ? 'workspace.support_pushes_on' : 'workspace.support_pushes_off',
    subjectType: 'user',
    subjectId: userId,
  })
}

export default setSupportPushes
