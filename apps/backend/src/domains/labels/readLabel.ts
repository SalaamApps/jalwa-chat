import type { Actor } from '@jalwa/shared/permissions/Actor'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCanManageLabels from './assertCanManageLabels.ts'

/**
 * A label as the people who may change it see it, with whether it shows beside people's names, which never syncs.
 * That is null for a label for rooms.
 */
const readLabel = async (db: DatabaseExecutor, actor: Actor, { labelId }: { labelId: string }) => {
  const label = await db
    .selectFrom('sync.label')
    .leftJoin('app.person_label_setting', 'app.person_label_setting.label_id', 'sync.label.id')
    .selectAll('sync.label')
    .select('app.person_label_setting.shown_beside_name')
    .where('sync.label.id', '=', labelId)
    .executeTakeFirst()
  if (!label) throw new NotFoundError('label')
  assertCanManageLabels(actor, { organisationId: label.organisation_id, workspaceId: label.workspace_id })

  return label
}

export default readLabel
