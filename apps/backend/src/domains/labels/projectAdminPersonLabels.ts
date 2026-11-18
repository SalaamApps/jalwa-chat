import { LabelAudience } from '@jalwa/shared/labels'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

type ProjectAdminPersonLabels = {
  organisationId: string
  userIds: string[]
}

/**
 * Recomputes the admin_person_label rows of these people: for each workspace they are in, each label for admins only
 * they have there. Keyed by workspace, so each workspace's admins see only their own people's. Writes only the
 * difference.
 */
const projectAdminPersonLabels = async (
  trx: Transaction<Database>,
  { organisationId, userIds }: ProjectAdminPersonLabels,
) => {
  if (userIds.length === 0) return

  const [workspaces, labels, existing] = await Promise.all([
    trx
      .selectFrom('sync.workspace_member')
      .select(['user_id', 'workspace_id'])
      .where('organisation_id', '=', organisationId)
      .where('user_id', 'in', userIds)
      .execute(),
    trx
      .selectFrom('app.person_label')
      .innerJoin('sync.label', 'sync.label.id', 'app.person_label.label_id')
      .select(['app.person_label.user_id', 'sync.label.id', 'sync.label.workspace_id'])
      .where('app.person_label.organisation_id', '=', organisationId)
      .where('app.person_label.user_id', 'in', userIds)
      .where('sync.label.audience', '=', LabelAudience.admins)
      .where('sync.label.archived_at', 'is', null)
      .execute(),
    trx
      .selectFrom('sync.admin_person_label')
      .innerJoin('app.workspace', 'app.workspace.id', 'sync.admin_person_label.workspace_id')
      .select([
        'sync.admin_person_label.id',
        'sync.admin_person_label.user_id',
        'sync.admin_person_label.workspace_id',
        'sync.admin_person_label.label_id',
      ])
      .where('app.workspace.organisation_id', '=', organisationId)
      .where('sync.admin_person_label.user_id', 'in', userIds)
      .execute(),
  ])

  const labelsByUserId = Map.groupBy(labels, (label) => label.user_id)
  const desired = workspaces.flatMap((membership) =>
    (labelsByUserId.get(membership.user_id) ?? [])
      .filter((label) => label.workspace_id === null || label.workspace_id === membership.workspace_id)
      .map((label) => ({ workspace_id: membership.workspace_id, user_id: membership.user_id, label_id: label.id })),
  )

  const getKey = (row: { workspace_id: string; user_id: string; label_id: string }) =>
    `${row.workspace_id}:${row.user_id}:${row.label_id}`
  const desiredKeys = new Set(desired.map(getKey))
  const existingKeys = new Set(existing.map(getKey))

  const staleIds = existing.filter((row) => !desiredKeys.has(getKey(row))).map((row) => row.id)
  if (staleIds.length > 0) await trx.deleteFrom('sync.admin_person_label').where('id', 'in', staleIds).execute()

  const missing = desired.filter((row) => !existingKeys.has(getKey(row)))
  if (missing.length > 0) {
    await trx
      .insertInto('sync.admin_person_label')
      .values(missing)
      .onConflict((conflict) => conflict.columns(['workspace_id', 'user_id', 'label_id']).doNothing())
      .execute()
  }
}

export default projectAdminPersonLabels
