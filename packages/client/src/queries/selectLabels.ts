import type { LabelAppliesTo, LabelAudience } from '@jalwa/shared/labels'
import type { InferResult, Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

type SelectLabels = { organisationId: string; workspaceId: string }

// The labels used in a workspace: its own and the organisation's, archived ones too, in the order admins set
const selectLabels = (db: Kysely<Database>, { organisationId, workspaceId }: SelectLabels) =>
  db
    .selectFrom('label')
    .select([
      'id',
      'name',
      'applies_to',
      'group_id',
      'organisation_id',
      'workspace_id',
      'audience',
      'color',
      'archived_at',
    ])
    .where('organisation_id', '=', organisationId)
    .where((eb) => eb.or([eb('workspace_id', 'is', null), eb('workspace_id', '=', workspaceId)]))
    .orderBy('position')
    .orderBy('name')
    .$narrowType<{ name: NotNull; applies_to: LabelAppliesTo; audience: LabelAudience }>()

export type LabelRow = InferResult<ReturnType<typeof selectLabels>>[number]

export default selectLabels
