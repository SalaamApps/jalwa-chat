import { LabelAppliesTo, type LabelAudience } from '@jalwa/shared/labels'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import ValidationError from '../../errors/ValidationError.ts'
import assertCanManageLabels from './assertCanManageLabels.ts'
import findWorkspaceOfOrganisationOrFail from './findWorkspaceOfOrganisationOrFail.ts'

export type CreateLabel = {
  organisationId: string
  // Leave out for a label of the whole organisation. A label in a group takes the group's.
  workspaceId?: string | null
  groupId?: string | null
  appliesTo: LabelAppliesTo
  name: string
  color?: string | null
  audience: LabelAudience
  // For labels for people: whether it shows beside the person's name
  shownBesideName?: boolean
  position?: number
}

/**
 * Makes a label for rooms or for people, in a group or standing alone. A label in a group belongs where the group
 * does and is for what the group is for.
 */
const createLabel = async (
  trx: Transaction<Database>,
  actor: Actor,
  {
    organisationId,
    workspaceId = null,
    groupId = null,
    appliesTo,
    name,
    color = null,
    audience,
    shownBesideName = false,
    position = 0,
  }: CreateLabel,
) => {
  const group = groupId
    ? await trx
        .selectFrom('sync.label_group')
        .selectAll()
        .where('id', '=', groupId)
        .where('organisation_id', '=', organisationId)
        .where('archived_at', 'is', null)
        .executeTakeFirst()
    : null
  if (groupId && !group) throw new NotFoundError('label_group')
  if (group && group.applies_to !== appliesTo) {
    throw new ValidationError([{ path: 'appliesTo', message: 'A label is for what its group is for.' }])
  }

  const scope = { organisationId, workspaceId: group ? group.workspace_id : workspaceId }
  assertCanManageLabels(actor, scope)
  if (scope.workspaceId) {
    await findWorkspaceOfOrganisationOrFail(trx, { organisationId, workspaceId: scope.workspaceId })
  }

  const label = await trx
    .insertInto('sync.label')
    .values({
      organisation_id: organisationId,
      workspace_id: scope.workspaceId,
      group_id: groupId,
      applies_to: appliesTo,
      name,
      color,
      audience,
      position,
    })
    .returningAll()
    .executeTakeFirstOrThrow()

  if (appliesTo === LabelAppliesTo.people) {
    await trx
      .insertInto('app.person_label_setting')
      .values({ label_id: label.id, shown_beside_name: shownBesideName })
      .execute()
  }

  await recordAuditEvent(trx, {
    organisationId,
    workspaceId: scope.workspaceId,
    actorUserId: actor.userId,
    action: 'label.create',
    subjectType: 'label',
    subjectId: label.id,
    details: { name, appliesTo, audience },
  })

  return label
}

export default createLabel
