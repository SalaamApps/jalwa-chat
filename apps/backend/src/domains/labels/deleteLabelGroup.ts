import type { Actor } from '@jalwa/shared/permissions/Actor'
import { sql, type Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import LabelGroupInUseError from '../../errors/LabelGroupInUseError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCanManageLabels from './assertCanManageLabels.ts'

/**
 * Deletes a group that holds no labels, archived ones included, and that no workspace groups its room list by. Its
 * labels have to be moved out or deleted first. People's own groupings may still name it. Apps leave out ids they do
 * not hold.
 */
const deleteLabelGroup = async (trx: Transaction<Database>, actor: Actor, { groupId }: { groupId: string }) => {
  // Locked, so no label can move into it between the checks and the delete
  const group = await trx
    .selectFrom('sync.label_group')
    .selectAll()
    .where('id', '=', groupId)
    .forUpdate()
    .executeTakeFirst()
  if (!group) throw new NotFoundError('label_group')
  assertCanManageLabels(actor, { organisationId: group.organisation_id, workspaceId: group.workspace_id })

  const [label, grouping] = await Promise.all([
    trx.selectFrom('sync.label').select('id').where('group_id', '=', groupId).limit(1).executeTakeFirst(),
    trx
      .selectFrom('app.workspace')
      .select('id')
      .where('organisation_id', '=', group.organisation_id)
      .where(sql<boolean>`default_grouping ? ${groupId}`)
      .limit(1)
      .executeTakeFirst(),
  ])
  if (label || grouping) throw new LabelGroupInUseError()

  await trx.deleteFrom('sync.label_group').where('id', '=', groupId).execute()

  await recordAuditEvent(trx, {
    organisationId: group.organisation_id,
    workspaceId: group.workspace_id,
    actorUserId: actor.userId,
    action: 'label_group.delete',
    subjectType: 'label_group',
    subjectId: groupId,
    details: { name: group.name },
  })
}

export default deleteLabelGroup
