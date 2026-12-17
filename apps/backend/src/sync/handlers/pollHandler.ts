import { PollPatchSchema, PollPutSchema } from '@jalwa/shared/uploads/tableSchemas'

import closePoll from '../../domains/polls/closePoll.ts'
import createPoll from '../../domains/polls/createPoll.ts'
import NotAllowedError from '../../errors/NotAllowedError.ts'
import parseData from '../parseData.ts'
import type { TableHandler } from '../UploadContext.ts'

const pollHandler: TableHandler = {
  put: async ({ trx, actor }, entry) => {
    const data = parseData(PollPutSchema, entry.data)
    await createPoll(
      trx,
      actor,
      {
        id: entry.id,
        messageId: data.message_id,
        question: data.question,
        options: data.options,
        allowsMultiple: data.allows_multiple,
        closesAt: data.closes_at ?? null,
        asksVotes: data.asks_votes,
        chosenUserIds: data.chosen_user_ids ?? null,
      },
      { via: 'upload' },
    )
  },

  // The one change a device makes to a poll is closing it
  patch: async ({ trx, actor }, entry) => {
    const data = parseData(PollPatchSchema, entry.data)
    if (!data.closed_at) throw new NotAllowedError()
    await closePoll(trx, actor, { pollId: entry.id }, { via: 'upload' })
  },
}

export default pollHandler
