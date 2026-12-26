import { LabelAppliesTo } from '@jalwa/shared/labels'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import NotInWorkspaceError from '../../errors/NotInWorkspaceError.ts'
import assertReachesPerson from '../../permissions/assertReachesPerson.ts'
import assertCan from '../../permissions/assertCan.ts'
import findApplicableLabelsOrFail from './findApplicableLabelsOrFail.ts'
import projectAdminPersonLabels from './projectAdminPersonLabels.ts'
import projectMemberLabelIds from './projectMemberLabelIds.ts'
import syncPersonLabelRooms from './syncPersonLabelRooms.ts'

type SetPersonLabels = {
  workspaceId: string
  userId: string
  // Every label for people the person should have, of this workspace's and the organisation's
  labelIds: string[]
}

/**
 * Sets a person's labels, as seen from one workspace: that workspace's labels for people and the organisation's.
 * Labels of other workspaces stay. Labelling a person is a change of access: they join every room their new labels
 * fill, in each workspace they are in, and leave those of labels taken away unless they are there another way. Their
 * member rows and the admins' copies change to match.
 */
const setPersonLabels = async (
  trx: Transaction<Database>,
  actor: Actor,
  { workspaceId, userId, labelIds }: SetPersonLabels,
) => {
  const workspace = await trx
    .selectFrom('app.workspace')
    .select(['id', 'organisation_id'])
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  const organisationId = workspace.organisation_id
  assertCan(actor, 'label.manage', { type: 'workspace', organisationId, workspaceId })
  await assertReachesPerson(trx, actor, { organisationId, workspaceId, userId })

  const member = await trx
    .selectFrom('sync.workspace_member')
    .select('id')
    .where('workspace_id', '=', workspaceId)
    .where('user_id', '=', userId)
    .executeTakeFirst()
  if (!member) throw new NotInWorkspaceError()

  await findApplicableLabelsOrFail(trx, { organisationId, workspaceId, appliesTo: LabelAppliesTo.people, labelIds })

  const current = await trx
    .selectFrom('app.person_label')
    .innerJoin('sync.label', 'sync.label.id', 'app.person_label.label_id')
    .select('app.person_label.label_id')
    .where('app.person_label.user_id', '=', userId)
    .where('app.person_label.organisation_id', '=', organisationId)
    .where((eb) => eb.or([eb('sync.label.workspace_id', 'is', null), eb('sync.label.workspace_id', '=', workspaceId)]))
    // Archived labels are off the picker, so a change never names them, and they stay as they are
    .where('sync.label.archived_at', 'is', null)
    .execute()

  const wanted = new Set(labelIds)
  const currentIds = new Set(current.map((row) => row.label_id))
  const removed = [...currentIds].filter((labelId) => !wanted.has(labelId))
  const added = [...wanted].filter((labelId) => !currentIds.has(labelId))

  if (removed.length > 0) {
    await trx.deleteFrom('app.person_label').where('user_id', '=', userId).where('label_id', 'in', removed).execute()
  }
  if (added.length > 0) {
    await trx
      .insertInto('app.person_label')
      .values(added.map((labelId) => ({ organisation_id: organisationId, user_id: userId, label_id: labelId })))
      .execute()
  }
  if (removed.length === 0 && added.length === 0) return

  await projectMemberLabelIds(trx, { organisationId, userIds: [userId] })
  await projectAdminPersonLabels(trx, { organisationId, userIds: [userId] })
  await syncPersonLabelRooms(trx, { organisationId, userId })

  await recordAuditEvent(trx, {
    organisationId,
    workspaceId,
    actorUserId: actor.userId,
    action: 'member.set_labels',
    subjectType: 'user',
    subjectId: userId,
    details: { added, removed },
  })
}

export default setPersonLabels
