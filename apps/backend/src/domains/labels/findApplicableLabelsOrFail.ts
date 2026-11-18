import { type LabelAppliesTo, LabelSelection } from '@jalwa/shared/labels'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import ValidationError from '../../errors/ValidationError.ts'

type FindApplicableLabels = {
  organisationId: string
  workspaceId: string
  appliesTo: LabelAppliesTo
  labelIds: readonly string[]
}

/**
 * Reads labels about to be put on a room or a person in a workspace, and refuses any that cannot go there: from
 * another organisation or workspace, for the other kind of thing, archived, or two from a group that takes one.
 */
const findApplicableLabelsOrFail = async (
  trx: Transaction<Database>,
  { organisationId, workspaceId, appliesTo, labelIds }: FindApplicableLabels,
) => {
  const uniqueIds = [...new Set(labelIds)]
  if (uniqueIds.length === 0) return []

  const labels = await trx
    .selectFrom('sync.label')
    .leftJoin('sync.label_group', 'sync.label_group.id', 'sync.label.group_id')
    .select([
      'sync.label.id',
      'sync.label.group_id',
      'sync.label.workspace_id',
      'sync.label.audience',
      'sync.label_group.selection',
    ])
    .where('sync.label.id', 'in', uniqueIds)
    .where('sync.label.organisation_id', '=', organisationId)
    .where('sync.label.applies_to', '=', appliesTo)
    .where('sync.label.archived_at', 'is', null)
    .where((eb) => eb.or([eb('sync.label.workspace_id', 'is', null), eb('sync.label.workspace_id', '=', workspaceId)]))
    .execute()
  if (labels.length !== uniqueIds.length) {
    throw new ValidationError([{ path: 'labelIds', message: 'One of these labels cannot be used here.' }])
  }

  const singleChoiceGroups = labels.flatMap((label) =>
    label.selection === LabelSelection.one && label.group_id ? [label.group_id] : [],
  )
  if (new Set(singleChoiceGroups).size !== singleChoiceGroups.length) {
    throw new ValidationError([{ path: 'labelIds', message: 'Pick one label from each group that takes one.' }])
  }

  return labels
}

export default findApplicableLabelsOrFail
