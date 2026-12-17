import { PushKind } from '@jalwa/shared/pushes'
import type { Transaction } from 'kysely'
import { z } from 'zod'

import type { Database } from '../../database/types.ts'
import pollVoteRemindersOf from '../../domains/polls/pollVoteRemindersOf.ts'
import findPushDevices from '../../domains/push/findPushDevices.ts'
import sendPushes from '../../domains/push/sendPushes.ts'
import enqueue from '../enqueue.ts'
import defineJobKind from '../JobKind.ts'

type PollTimes = { id: string; created_at: Date; closes_at: Date | null; closed_at: Date | null }

const keyOf = (pollId: string) => `remind_poll_vote:${pollId}`

/**
 * Reminds the people a poll asks to vote, who haven't yet, by pollVoteRemindersOf's times. Quiet hours hold a
 * reminder back. One job per poll, which adds its next run before it sends, so a failed send doesn't skip it. A poll
 * closed, or whose message or room was deleted, sends nothing more.
 */
const remindPollVoteJob = defineJobKind({
  name: 'remind_poll_vote',
  lane: 'urgent',
  schema: z.object({ pollId: z.uuid() }),
  maxAttempts: 2,
  leaseMs: 5 * 60 * 1000, // 5 mins
  backoffMs: () => 60 * 1000, // 1 min
  run: async ({ db, push }, { pollId }) => {
    const poll = await db
      .selectFrom('sync.poll')
      .innerJoin('app.room', 'app.room.id', 'sync.poll.room_id')
      .innerJoin('sync.message', 'sync.message.id', 'sync.poll.message_id')
      .selectAll('sync.poll')
      .where('sync.poll.id', '=', pollId)
      .where('sync.poll.asks_votes', '=', true)
      .where('sync.poll.closed_at', 'is', null)
      .where('app.room.deleted_at', 'is', null)
      .where('sync.message.deleted_at', 'is', null)
      .executeTakeFirst()
    if (!poll) return

    const { isDue, nextAt } = pollVoteRemindersOf({
      createdAt: poll.created_at,
      closesAt: poll.closes_at,
      now: new Date(),
    })
    if (nextAt) {
      await db
        .transaction()
        .execute((trx) => enqueue(trx, remindPollVoteJob, { pollId }, { key: keyOf(pollId), dueAt: nextAt }))
    }
    if (!isDue) return

    const waiting = await db
      .selectFrom('sync.poll_recipient')
      .select('user_id')
      .where('poll_id', '=', pollId)
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom('sync.poll_vote')
              .select('id')
              .where('poll_id', '=', pollId)
              .whereRef('sync.poll_vote.user_id', '=', 'sync.poll_recipient.user_id'),
          ),
        ),
      )
      .execute()
    if (waiting.length === 0) return

    const devices = await findPushDevices(db, {
      userIds: waiting.map((row) => row.user_id),
      workspaceId: poll.workspace_id,
      ignoreQuietHours: false,
    })
    await sendPushes(db, push, devices, {
      kind: PushKind.vote,
      roomId: poll.room_id,
      messageId: poll.message_id,
      important: false,
    })
  },
})

export default remindPollVoteJob

// Adds the job for a poll's next reminder, if one is still ahead
export const enqueuePollVoteReminder = async (trx: Transaction<Database>, poll: PollTimes) => {
  if (poll.closed_at) return
  const { nextAt } = pollVoteRemindersOf({ createdAt: poll.created_at, closesAt: poll.closes_at, now: new Date() })
  if (!nextAt) return
  await enqueue(trx, remindPollVoteJob, { pollId: poll.id }, { key: keyOf(poll.id), dueAt: nextAt })
}
