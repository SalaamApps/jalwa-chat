import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import findShownLabelIds from './findShownLabelIds.ts'

type ProjectMemberLabelIds = {
  organisationId: string
  userIds: string[]
}

/**
 * Brings the labels shown beside these people's names in step on all their member rows in the organisation, left
 * rooms included. Writes only rows that changed. The reconcile writes the same copy when it touches a member row.
 */
const projectMemberLabelIds = async (
  trx: Transaction<Database>,
  { organisationId, userIds }: ProjectMemberLabelIds,
) => {
  if (userIds.length === 0) return

  const [members, getShownLabelIds] = await Promise.all([
    trx
      .selectFrom('sync.room_member')
      .innerJoin('app.workspace', 'app.workspace.id', 'sync.room_member.workspace_id')
      .select([
        'sync.room_member.id',
        'sync.room_member.user_id',
        'sync.room_member.workspace_id',
        'sync.room_member.label_ids',
      ])
      .where('app.workspace.organisation_id', '=', organisationId)
      .where('sync.room_member.user_id', 'in', userIds)
      .execute(),
    findShownLabelIds(trx, { organisationId, userIds }),
  ])

  for (const member of members) {
    const labelIds = getShownLabelIds(member.user_id, member.workspace_id)
    if (JSON.stringify(labelIds) === JSON.stringify(member.label_ids)) continue

    await trx
      .updateTable('sync.room_member')
      .set({ label_ids: JSON.stringify(labelIds) })
      .where('id', '=', member.id)
      .execute()
  }
}

export default projectMemberLabelIds
