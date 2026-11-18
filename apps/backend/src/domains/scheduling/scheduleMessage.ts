import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import IdConflictError from '../../errors/IdConflictError.ts'
import enqueue from '../../jobs/enqueue.ts'
import sendScheduledMessageJob from '../../jobs/kinds/sendScheduledMessageJob.ts'
import assertCanPost from '../messages/assertCanPost.ts'
import findRoomTargetOrFail from '../rooms/findRoomTargetOrFail.ts'
import censorText from '../safety/censorText.ts'
import loadBlockedWords from '../safety/loadBlockedWords.ts'

export type ScheduleMessage = {
  id: string
  roomId: string
  content: string
  replyToMessageId?: string | null
  threadId?: string | null
  sendAt: Date
}

/**
 * Keeps a message to post at a time its author chose, with a job due then, added together. The text is censored now,
 * so the original is never stored. One whose time has passed by the time it uploads goes out at once. Sending the
 * same one twice keeps it once.
 */
const scheduleMessage = async (
  trx: Transaction<Database>,
  actor: Actor,
  { id, roomId, content, replyToMessageId = null, threadId = null, sendAt }: ScheduleMessage,
  options: CanOptions = {},
) => {
  const existing = await trx.selectFrom('sync.scheduled_message').selectAll().where('id', '=', id).executeTakeFirst()
  if (existing) {
    if (existing.user_id === actor.userId && existing.room_id === roomId) return existing
    throw new IdConflictError()
  }

  const { room, target } = await findRoomTargetOrFail(trx, roomId)
  assertCanPost(actor, room, target, options)

  const scheduled = await trx
    .insertInto('sync.scheduled_message')
    .values({
      id,
      room_id: roomId,
      workspace_id: room.workspace_id,
      user_id: actor.userId,
      content: censorText(content, await loadBlockedWords(trx, room.organisation_id)),
      reply_to_message_id: replyToMessageId,
      thread_id: threadId,
      send_at: sendAt,
    })
    .returningAll()
    .executeTakeFirstOrThrow()

  await enqueue(
    trx,
    sendScheduledMessageJob,
    { scheduledMessageId: id },
    { dueAt: sendAt, key: `send_scheduled_message:${id}` },
  )

  return scheduled
}

export default scheduleMessage
