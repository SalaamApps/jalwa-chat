import { LabelAudience } from '@jalwa/shared/labels'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

type FindShownLabelIds = {
  organisationId: string
  userIds: string[]
}

/**
 * The labels for everyone that show beside each person's name, for copying onto their member rows. A workspace's own
 * labels show only in that workspace's rooms, and an organisation's show in every room. In the order of their groups,
 * then their own, with labels that stand alone last.
 *
 * @example
 * const getShownLabelIds = await findShownLabelIds(trx, { organisationId, userIds })
 * getShownLabelIds(userId, room.workspace_id)
 */
const findShownLabelIds = async (
  trx: Transaction<Database>,
  { organisationId, userIds }: FindShownLabelIds,
): Promise<(userId: string, workspaceId: string) => string[]> => {
  if (userIds.length === 0) return () => []

  const rows = await trx
    .selectFrom('app.person_label')
    .innerJoin('sync.label', 'sync.label.id', 'app.person_label.label_id')
    .innerJoin('app.person_label_setting', 'app.person_label_setting.label_id', 'sync.label.id')
    .leftJoin('sync.label_group', 'sync.label_group.id', 'sync.label.group_id')
    .select(['app.person_label.user_id', 'sync.label.id', 'sync.label.workspace_id'])
    .where('app.person_label.organisation_id', '=', organisationId)
    .where('app.person_label.user_id', 'in', userIds)
    .where('sync.label.audience', '=', LabelAudience.everyone)
    .where('sync.label.archived_at', 'is', null)
    .where('app.person_label_setting.shown_beside_name', '=', true)
    .orderBy((eb) => eb.fn.coalesce('sync.label_group.position', eb.lit(2147483647)))
    .orderBy('sync.label_group.id')
    .orderBy('sync.label.position')
    .orderBy('sync.label.id')
    .execute()

  const rowsByUserId = Map.groupBy(rows, (row) => row.user_id)

  return (userId, workspaceId) =>
    (rowsByUserId.get(userId) ?? [])
      .filter((row) => row.workspace_id === null || row.workspace_id === workspaceId)
      .map((row) => row.id)
}

export default findShownLabelIds
