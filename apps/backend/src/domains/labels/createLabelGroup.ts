import type { LabelAppliesTo, LabelSelection } from '@jalwa/shared/labels'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import findWorkspaceOfOrganisationOrFail from './findWorkspaceOfOrganisationOrFail.ts'
import assertCanManageLabels from './assertCanManageLabels.ts'

export type CreateLabelGroup = {
  organisationId: string
  // Leave out for a group of the whole organisation
  workspaceId?: string | null
  appliesTo: LabelAppliesTo
  name: string
  selection: LabelSelection
  position?: number
}

// Makes a group of labels for rooms or for people, such as "Branch" or "Role"
const createLabelGroup = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, workspaceId = null, appliesTo, name, selection, position = 0 }: CreateLabelGroup,
) => {
  assertCanManageLabels(actor, { organisationId, workspaceId })
  if (workspaceId) await findWorkspaceOfOrganisationOrFail(trx, { organisationId, workspaceId })

  const group = await trx
    .insertInto('sync.label_group')
    .values({
      organisation_id: organisationId,
      workspace_id: workspaceId,
      applies_to: appliesTo,
      name,
      selection,
      position,
    })
    .returningAll()
    .executeTakeFirstOrThrow()

  await recordAuditEvent(trx, {
    organisationId,
    workspaceId,
    actorUserId: actor.userId,
    action: 'label_group.create',
    subjectType: 'label_group',
    subjectId: group.id,
    details: { name, appliesTo },
  })

  return group
}

export default createLabelGroup
