import type { LabelAudience } from '@jalwa/shared/labels'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import enqueue from '../../jobs/enqueue.ts'
import refreshLabelCopiesJob from '../../jobs/kinds/refreshLabelCopiesJob.ts'
import assertCanManageLabels from './assertCanManageLabels.ts'

export type UpdateLabelPayload = {
  labelId: string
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
 */
const updateLabel = async (
  trx: Transaction<Database>,
  actor: Actor,
  { labelId, name, color, audience, shownBesideName, position, archived }: UpdateLabelPayload,
) => {
  const label = await trx.selectFrom('sync.label').selectAll().where('id', '=', labelId).executeTakeFirst()
  if (!label) throw new NotFoundError('label')
  assertCanManageLabels(actor, { organisationId: label.organisation_id, workspaceId: label.workspace_id })

  const changes = {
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

  const changesCopies =
    audience !== undefined || shownBesideName !== undefined || position !== undefined || archived !== undefined
  if (changesCopies) await enqueue(trx, refreshLabelCopiesJob, { labelId }, { key: `refresh_label_copies:${labelId}` })

  await recordAuditEvent(trx, {
    organisationId: label.organisation_id,
    workspaceId: label.workspace_id,
    actorUserId: actor.userId,
    action: 'label.update',
    subjectType: 'label',
    subjectId: labelId,
    details: { name, audience, shownBesideName, archived },
  })

  return updated
}

export default updateLabel
