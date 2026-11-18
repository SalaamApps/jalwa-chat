import { LabelAppliesTo } from '@jalwa/shared/labels'
import { GROUPING_GROUPS_MAX } from '@jalwa/shared/limits'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import ValidationError from '../../errors/ValidationError.ts'
import assertCan from '../../permissions/assertCan.ts'

/**
 * Sets the label groups a workspace's room list is grouped by, up to three in order, and copies them onto everyone's
 * workspace membership so it reaches their devices. Each person can still choose their own.
 */
const setDefaultGrouping = async (
  trx: Transaction<Database>,
  actor: Actor,
  { workspaceId, groupIds }: { workspaceId: string; groupIds: string[] },
) => {
  const workspace = await trx
    .selectFrom('app.workspace')
    .select(['id', 'organisation_id'])
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  assertCan(actor, 'workspace.edit', { type: 'workspace', organisationId: workspace.organisation_id, workspaceId })

  const uniqueIds = [...new Set(groupIds)]
  if (uniqueIds.length !== groupIds.length || uniqueIds.length > GROUPING_GROUPS_MAX) {
    throw new ValidationError([{ path: 'groupIds', message: 'Pick up to three different groups.' }])
  }

  const groups =
    uniqueIds.length === 0
      ? []
      : await trx
          .selectFrom('sync.label_group')
          .select('id')
          .where('id', 'in', uniqueIds)
          .where('organisation_id', '=', workspace.organisation_id)
          .where('applies_to', '=', LabelAppliesTo.rooms)
          .where('archived_at', 'is', null)
          .where((eb) => eb.or([eb('workspace_id', 'is', null), eb('workspace_id', '=', workspaceId)]))
          .execute()
  if (groups.length !== uniqueIds.length) {
    throw new ValidationError([{ path: 'groupIds', message: 'One of these groups cannot be used here.' }])
  }

  const grouping = JSON.stringify(uniqueIds)
  await trx.updateTable('app.workspace').set({ default_grouping: grouping }).where('id', '=', workspaceId).execute()
  await trx
    .updateTable('sync.workspace_member')
    .set({ default_grouping: grouping })
    .where('workspace_id', '=', workspaceId)
    .where((eb) => eb('default_grouping', '!=', eb.val(grouping).$castTo<string[]>()))
    .execute()

  await recordAuditEvent(trx, {
    organisationId: workspace.organisation_id,
    workspaceId,
    actorUserId: actor.userId,
    action: 'workspace.set_default_grouping',
    subjectType: 'workspace',
    subjectId: workspaceId,
    details: { groupIds: uniqueIds },
  })
}

export default setDefaultGrouping
