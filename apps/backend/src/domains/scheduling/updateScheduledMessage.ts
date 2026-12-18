import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import enqueue from '../../jobs/enqueue.ts'
import sendScheduledMessageJob from '../../jobs/kinds/sendScheduledMessageJob.ts'
import censorText from '../safety/censorText.ts'
import loadBlockedWords from '../safety/loadBlockedWords.ts'

type UpdateScheduledMessage = {
  id: string
  content?: string
  sendAt?: Date
}

/**
 * Changes the text or time of the actor's own scheduled message, while it has not gone out. An earlier time brings its
 * job forward. A later one leaves the job where it is, and the job waits again when it finds the message not yet due.
 */
const updateScheduledMessage = async (
  trx: Transaction<Database>,
  actor: Actor,
  { id, content, sendAt }: UpdateScheduledMessage,
) => {
  const scheduled = await trx
    .selectFrom('sync.scheduled_message')
    .innerJoin('app.room', 'app.room.id', 'sync.scheduled_message.room_id')
    .select([
      'sync.scheduled_message.id',
      'sync.scheduled_message.room_id',
      'sync.scheduled_message.workspace_id',
      'sync.scheduled_message.send_at',
      'app.room.organisation_id',
    ])
    .where('sync.scheduled_message.id', '=', id)
    .where('sync.scheduled_message.user_id', '=', actor.userId)
    .forUpdate()
    .executeTakeFirst()
  if (!scheduled) throw new NotFoundError('scheduled_message')

  await trx
    .updateTable('sync.scheduled_message')
    .set({
      ...(content !== undefined
        ? { content: censorText(content, await loadBlockedWords(trx, scheduled.organisation_id)) }
        : {}),
      ...(sendAt !== undefined ? { send_at: sendAt } : {}),
      updated_at: new Date(),
    })
    .where('id', '=', id)
    .execute()

  if (sendAt) {
    await enqueue(
      trx,
      sendScheduledMessageJob,
      { scheduledMessageId: id },
      { dueAt: sendAt, key: `send_scheduled_message:${id}` },
    )
  }

  if (sendAt && sendAt.getTime() !== scheduled.send_at.getTime()) {
    await recordAuditEvent(trx, {
      organisationId: scheduled.organisation_id,
      workspaceId: scheduled.workspace_id,
      actorUserId: actor.userId,
      action: 'scheduled_message.reschedule',
      subjectType: 'scheduled_message',
      subjectId: id,
      details: { roomId: scheduled.room_id, from: scheduled.send_at, to: sendAt },
    })
  }
}

export default updateScheduledMessage
