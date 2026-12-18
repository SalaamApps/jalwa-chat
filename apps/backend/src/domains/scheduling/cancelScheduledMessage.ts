import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'

// Cancels the actor's own scheduled message. Its job finds nothing to send. Cancelling one that is not there changes nothing.
const cancelScheduledMessage = async (trx: Transaction<Database>, actor: Actor, { id }: { id: string }) => {
  const cancelled = await trx
    .deleteFrom('sync.scheduled_message')
    .where('id', '=', id)
    .where('user_id', '=', actor.userId)
    .returning(['room_id', 'workspace_id'])
    .executeTakeFirst()
  if (!cancelled) return

  const room = await trx
    .selectFrom('app.room')
    .select('organisation_id')
    .where('id', '=', cancelled.room_id)
    .executeTakeFirstOrThrow()
  await recordAuditEvent(trx, {
    organisationId: room.organisation_id,
    workspaceId: cancelled.workspace_id,
    actorUserId: actor.userId,
    action: 'scheduled_message.cancel',
    subjectType: 'scheduled_message',
    subjectId: id,
    details: { roomId: cancelled.room_id },
  })
}

export default cancelScheduledMessage
