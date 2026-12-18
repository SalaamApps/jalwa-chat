import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Kysely } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import enqueue from '../../jobs/enqueue.ts'
import nudgeJob from '../../jobs/kinds/nudgeJob.ts'
import { NUDGES_PER_PERSON, NUDGES_PER_SENDER } from '../../limits.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import assertCanPost from '../messages/assertCanPost.ts'
import findRoomTargetOrFail from '../rooms/findRoomTargetOrFail.ts'
import canBeNudged from './canBeNudged.ts'

type NudgeAboutMessage = {
  messageId: string
  userId: string
}

/**
 * Asks someone for their attention on a message the actor sent, with a push that has its own vibration. Only about
 * one's own message, in a room the actor may post in, to someone who may be nudged (see canBeNudged). One to the same person every 10
 * minutes, and it goes in the activity log, so it can't be used to pester anyone unseen.
 */
const nudgeAboutMessage = async (db: Kysely<Database>, actor: Actor, { messageId, userId }: NudgeAboutMessage) => {
  const message = await db
    .selectFrom('sync.message')
    .selectAll()
    .where('id', '=', messageId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (message?.author_user_id !== actor.userId) throw new NotFoundError('message')
  const { room, target } = await findRoomTargetOrFail(db, message.room_id)
  assertCanPost(actor, room, target)

  // The same answer as for a stranger, so it tells the sender nothing, such as that they were hidden
  if (!(await canBeNudged(db, message, target, userId))) throw new NotFoundError('member')

  await db.transaction().execute(async (trx) => {
    // Counted with the nudge, so a refused or failed one counts for nothing. The person first, so tapping the same
    // name again doesn't use up the sender's hour
    await consumeRateLimit(trx, `nudge:person:${actor.userId}:${userId}`, NUDGES_PER_PERSON)
    await consumeRateLimit(trx, `nudge:sender:${actor.userId}`, NUDGES_PER_SENDER)
    await enqueue(trx, nudgeJob, { messageId, userId })
    await recordAuditEvent(trx, {
      organisationId: room.organisation_id,
      workspaceId: room.workspace_id,
      actorUserId: actor.userId,
      action: 'message.nudge',
      subjectType: 'user',
      subjectId: userId,
      details: { roomId: room.id, messageId },
    })
  })
}

export default nudgeAboutMessage
