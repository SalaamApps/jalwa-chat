import { PollVotePutSchema } from '@jalwa/shared/uploads/tableSchemas'

import castVote from '../../domains/polls/castVote.ts'
import retractVote from '../../domains/polls/retractVote.ts'
import parseData from '../parseData.ts'
import type { TableHandler, UploadContext } from '../UploadContext.ts'

const findPollId = async ({ trx, actor }: UploadContext, id: string) => {
  const row = await trx
    .selectFrom('sync.poll_vote')
    .select('poll_id')
    .where('id', '=', id)
    .where('user_id', '=', actor.userId)
    .executeTakeFirst()
  return row?.poll_id
}

const vote = async (context: UploadContext, id: string, data: Record<string, unknown>) => {
  const parsed = parseData(PollVotePutSchema, data)
  await castVote(
    context.trx,
    context.actor,
    { id, pollId: parsed.poll_id, optionIds: parsed.option_ids, votedAt: parsed.voted_at },
    { via: 'upload' },
  )
}

const pollVoteHandler: TableHandler = {
  put: async (context, entry) => {
    await vote(context, entry.id, entry.data ?? {})
  },

  patch: async (context, entry) => {
    const pollId = (entry.data?.poll_id as string | undefined) ?? (await findPollId(context, entry.id))
    await vote(context, entry.id, { ...entry.data, poll_id: pollId })
  },

  delete: async (context, entry) => {
    const pollId = await findPollId(context, entry.id)
    if (pollId) await retractVote(context.trx, context.actor, { pollId })
  },
}

export default pollVoteHandler
