import type { LabelAudience } from '@jalwa/shared/labels'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import ValidationError from '../../errors/ValidationError.ts'
import enqueue from '../../jobs/enqueue.ts'
import refreshLabelCopiesJob from '../../jobs/kinds/refreshLabelCopiesJob.ts'
import assertCanManageLabels from './assertCanManageLabels.ts'

export type UpdateLabelPayload = {
  labelId: string
  // Moves the label into this group, or out of its group with null
  groupId?: string | null
  name?: string
  color?: string | null
  audience?: LabelAudience
  shownBesideName?: boolean
  position?: number
  archived?: boolean
}

/**
 * Changes a label. Renaming it rewrites one row. A change to who sees it, whether it shows beside names, its order or
 * whether it is archived changes the copies of it on member rows and room lists too, which a job brings in step.
 * Archiving keeps everything it fills, and only takes it off lists and pickers.
 *
 * A label moves only into a group for the same kind of thing and of the same workspace, or of the whole organisation
 * when the label is, so moving never changes who may see or apply it. Moving into a group that takes one label keeps
 * what rooms and people already have, and the rule applies to their next change, as when a group changes to one.
 */
const updateLabel = async (
  trx: Transaction<Database>,
  actor: Actor,
  { labelId, groupId, name, color, audience, shownBesideName, position, archived }: UpdateLabelPayload,
) => {
  const label = await trx.selectFrom('sync.label').selectAll().where('id', '=', labelId).executeTakeFirst()
  if (!label) throw new NotFoundError('label')
  assertCanManageLabels(actor, { organisationId: label.organisation_id, workspaceId: label.workspace_id })

  if (groupId) {
    const group = await trx
      .selectFrom('sync.label_group')
      .select(['applies_to', 'workspace_id'])
      .where('id', '=', groupId)
      .where('organisation_id', '=', label.organisation_id)
      .where('archived_at', 'is', null)
      .executeTakeFirst()
    if (!group) throw new NotFoundError('label_group')
    if (group.applies_to !== label.applies_to) {
      throw new ValidationError([{ path: 'groupId', message: 'A label is for what its group is for.' }])
    }
    if (group.workspace_id !== label.workspace_id) {
      throw new ValidationError([{ path: 'groupId', message: 'A label moves only into a group where it belongs.' }])
    }
  }

  const changes = {
    ...(groupId !== undefined ? { group_id: groupId } : {}),
    ...(name !== undefined ? { name } : {}),
    ...(color !== undefined ? { color } : {}),
    ...(audience !== undefined ? { audience } : {}),
    ...(position !== undefined ? { position } : {}),
    ...(archived !== undefined ? { archived_at: archived ? (label.archived_at ?? new Date()) : null } : {}),
  }
  const updated =
    Object.keys(changes).length === 0
      ? label
      : await trx
          .updateTable('sync.label')
          .set(changes)
          .where('id', '=', labelId)
          .returningAll()
          .executeTakeFirstOrThrow()

  if (shownBesideName !== undefined) {
    await trx
      .updateTable('app.person_label_setting')
      .set({ shown_beside_name: shownBesideName })
      .where('label_id', '=', labelId)
      .execute()
  }

  // Copies are in the order of their groups
  const changesCopies =
    groupId !== undefined ||
    audience !== undefined ||
    shownBesideName !== undefined ||
    position !== undefined ||
    archived !== undefined
  if (changesCopies) await enqueue(trx, refreshLabelCopiesJob, { labelId }, { key: `refresh_label_copies:${labelId}` })

  await recordAuditEvent(trx, {
    organisationId: label.organisation_id,
    workspaceId: label.workspace_id,
    actorUserId: actor.userId,
    action: 'label.update',
    subjectType: 'label',
    subjectId: labelId,
    details: { name, groupId, audience, shownBesideName, archived },
  })

  return updated
}

export default updateLabel
