import type { LabelAppliesTo, LabelSelection } from '@jalwa/shared/labels'
import type { InferResult, Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

type SelectLabelGroups = { organisationId: string; workspaceId: string }

// The label groups used in a workspace: its own and the organisation's, archived ones too, in the order admins set
const selectLabelGroups = (db: Kysely<Database>, { organisationId, workspaceId }: SelectLabelGroups) =>
  db
    .selectFrom('label_group')
    .selectAll()
    .where('organisation_id', '=', organisationId)
    .where((eb) => eb.or([eb('workspace_id', 'is', null), eb('workspace_id', '=', workspaceId)]))
    .orderBy('position')
    .orderBy('name')
    .$narrowType<{ name: NotNull; applies_to: LabelAppliesTo; selection: LabelSelection }>()

export type LabelGroupRow = InferResult<ReturnType<typeof selectLabelGroups>>[number]

export default selectLabelGroups
