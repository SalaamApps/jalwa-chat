import type { LabelSelection } from '@jalwa/shared/labels'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import enqueue from '../../jobs/enqueue.ts'
import refreshLabelCopiesJob from '../../jobs/kinds/refreshLabelCopiesJob.ts'
import assertCanManageLabels from './assertCanManageLabels.ts'

export type UpdateLabelGroupPayload = {
  groupId: string
  name?: string
  selection?: LabelSelection
  position?: number
  archived?: boolean
}

/**
 * Changes a label group. Moving it changes the order of its labels where they are copied, which a job brings in step
 * for each of them. Changing it to one label each applies to the next change of a room's or person's labels.
 */
const updateLabelGroup = async (
  trx: Transaction<Database>,
  actor: Actor,
  { groupId, name, selection, position, archived }: UpdateLabelGroupPayload,
) => {
  const group = await trx.selectFrom('sync.label_group').selectAll().where('id', '=', groupId).executeTakeFirst()
  if (!group) throw new NotFoundError('label_group')
  assertCanManageLabels(actor, { organisationId: group.organisation_id, workspaceId: group.workspace_id })

  const changes = {
    ...(name !== undefined ? { name } : {}),
    ...(selection !== undefined ? { selection } : {}),
    ...(position !== undefined ? { position } : {}),
    ...(archived !== undefined ? { archived_at: archived ? (group.archived_at ?? new Date()) : null } : {}),
  }
  const updated =
    Object.keys(changes).length === 0
      ? group
      : await trx
          .updateTable('sync.label_group')
          .set(changes)
          .where('id', '=', groupId)
          .returningAll()
          .executeTakeFirstOrThrow()

  if (position !== undefined) {
    const labels = await trx.selectFrom('sync.label').select('id').where('group_id', '=', groupId).execute()
    for (const label of labels) {
      await enqueue(trx, refreshLabelCopiesJob, { labelId: label.id }, { key: `refresh_label_copies:${label.id}` })
    }
  }

  await recordAuditEvent(trx, {
    organisationId: group.organisation_id,
    workspaceId: group.workspace_id,
    actorUserId: actor.userId,
    action: 'label_group.update',
    subjectType: 'label_group',
    subjectId: groupId,
    details: { name, selection, archived },
  })

  return updated
}

export default updateLabelGroup
