import type { Kysely } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import AppError from '../../errors/AppError.ts'
import enqueue from '../../jobs/enqueue.ts'
import sendScheduledMessageJob from '../../jobs/kinds/sendScheduledMessageJob.ts'
import loadActor from '../../permissions/loadActor.ts'
import postMessage from '../messages/postMessage.ts'

// A rejected write from a scheduled message names this in place of a device, so the app knows where it came from
export const SCHEDULED_CLIENT_ID = 'scheduled'

/**
 * Posts a scheduled message that has fallen due, with its own id, as its author. It goes out even if the
 * organisation has become read-only. If its author can no longer post in the room, nothing of the attempt is kept and
 * it becomes a rejected write with its text, so they can copy it or try again. Running twice posts it once.
 */
const sendScheduledMessage = async (db: Kysely<Database>, scheduledMessageId: string) => {
  try {
    await db.transaction().execute(async (trx) => {
      const scheduled = await trx
        .selectFrom('sync.scheduled_message')
        .selectAll()
        .where('id', '=', scheduledMessageId)
        .forUpdate()
        .executeTakeFirst()
      if (!scheduled) return

      // Moved to a later time since this job was due
      if (scheduled.send_at.getTime() > Date.now()) {
        const key = `send_scheduled_message:${scheduled.id}`
        await enqueue(trx, sendScheduledMessageJob, { scheduledMessageId }, { dueAt: scheduled.send_at, key })
        return
      }

      await postMessage(
        trx,
        await loadActor(trx, scheduled.user_id),
        {
          id: scheduled.id,
          roomId: scheduled.room_id,
          content: scheduled.content,
          replyToMessageId: scheduled.reply_to_message_id,
          threadId: scheduled.thread_id,
          clientCreatedAt: scheduled.send_at,
        },
        { via: 'scheduled' },
      )
      await trx.deleteFrom('sync.scheduled_message').where('id', '=', scheduled.id).execute()
    })
  } catch (error) {
    if (!(error instanceof AppError)) throw error
    await rejectScheduledMessage(db, scheduledMessageId, error)
  }
}

export default sendScheduledMessage

const rejectScheduledMessage = (db: Kysely<Database>, scheduledMessageId: string, error: AppError) =>
  db.transaction().execute(async (trx) => {
    const scheduled = await trx
      .selectFrom('sync.scheduled_message')
      .selectAll()
      .where('id', '=', scheduledMessageId)
      .forUpdate()
      .executeTakeFirst()
    if (!scheduled) return

    await trx
      .insertInto('sync.write_rejection')
      .values({
        user_id: scheduled.user_id,
        client_id: SCHEDULED_CLIENT_ID,
        transaction_id: null,
        table_name: 'scheduled_message',
        row_id: scheduled.id,
        operation: 'PUT',
        reason_code: error.code,
        reason: error.message,
        content: JSON.stringify({ room_id: scheduled.room_id, content: scheduled.content, send_at: scheduled.send_at }),
      })
      .onConflict((conflict) =>
        conflict.columns(['user_id', 'client_id', 'transaction_id', 'table_name', 'row_id', 'operation']).doNothing(),
      )
      .execute()
    await trx.deleteFrom('sync.scheduled_message').where('id', '=', scheduled.id).execute()

    const room = await trx
      .selectFrom('app.room')
      .select('organisation_id')
      .where('id', '=', scheduled.room_id)
      .executeTakeFirstOrThrow()
    await recordAuditEvent(trx, {
      organisationId: room.organisation_id,
      workspaceId: scheduled.workspace_id,
      actorUserId: null,
      action: 'scheduled_message.reject',
      subjectType: 'scheduled_message',
      subjectId: scheduled.id,
      details: { roomId: scheduled.room_id, authorUserId: scheduled.user_id, reasonCode: error.code },
    })
  })
