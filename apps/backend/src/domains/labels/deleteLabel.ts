import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import LabelInUseError from '../../errors/LabelInUseError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCanManageLabels from './assertCanManageLabels.ts'

/**
 * Deletes a label nothing uses, such as one made by mistake. A label on anyone or any room, that fills a room, or that
 * a pending invite gives is refused, since deleting it would change who is in which room. Archiving is the way to
 * retire one of those. Invites that can no longer be accepted keep it only as history, so those links go with it.
 *
 * People's own chips may still name it. Apps leave out ids they do not hold.
 */
const deleteLabel = async (trx: Transaction<Database>, actor: Actor, { labelId }: { labelId: string }) => {
  // Locked, so nothing can start using it between the checks and the delete
  const label = await trx.selectFrom('sync.label').selectAll().where('id', '=', labelId).forUpdate().executeTakeFirst()
  if (!label) throw new NotFoundError('label')
  assertCanManageLabels(actor, { organisationId: label.organisation_id, workspaceId: label.workspace_id })

  const uses = await Promise.all([
    trx.selectFrom('app.person_label').select('label_id').where('label_id', '=', labelId).limit(1).executeTakeFirst(),
    trx.selectFrom('app.room_label').select('label_id').where('label_id', '=', labelId).limit(1).executeTakeFirst(),
    trx
      .selectFrom('app.room_person_label')
      .select('label_id')
      .where('label_id', '=', labelId)
      .limit(1)
      .executeTakeFirst(),
    trx
      .selectFrom('app.room_member_source')
      .select('label_id')
      .where('label_id', '=', labelId)
      .limit(1)
      .executeTakeFirst(),
    trx
      .selectFrom('app.invite_label')
      .innerJoin('app.invite', 'app.invite.id', 'app.invite_label.invite_id')
      .select('app.invite_label.label_id')
      .where('app.invite_label.label_id', '=', labelId)
      .where('app.invite.accepted_at', 'is', null)
      .where('app.invite.revoked_at', 'is', null)
      .where('app.invite.expires_at', '>', new Date())
      .limit(1)
      .executeTakeFirst(),
  ])
  if (uses.some(Boolean)) throw new LabelInUseError()

  await trx.deleteFrom('app.invite_label').where('label_id', '=', labelId).execute()
  await trx.deleteFrom('sync.admin_person_label').where('label_id', '=', labelId).execute()
  await trx.deleteFrom('app.person_label_setting').where('label_id', '=', labelId).execute()
  await trx.deleteFrom('sync.label').where('id', '=', labelId).execute()

  await recordAuditEvent(trx, {
    organisationId: label.organisation_id,
    workspaceId: label.workspace_id,
    actorUserId: actor.userId,
    action: 'label.delete',
    subjectType: 'label',
    subjectId: labelId,
    details: { name: label.name },
  })
}

export default deleteLabel
