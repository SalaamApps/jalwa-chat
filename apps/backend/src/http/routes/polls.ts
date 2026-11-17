import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { POLL_OPTIONS_MAX } from '@jalwa/shared/limits'
import { Hono } from 'hono'
import { z } from 'zod'

import castVote from '../../domains/polls/castVote.ts'
import closePoll from '../../domains/polls/closePoll.ts'
import retractVote from '../../domains/polls/retractVote.ts'
import parseIdParam from '../parseIdParam.ts'
import parseJson from '../parseJson.ts'
import requireActor, { type ActorEnv } from '../requireActor.ts'
import requireSession from '../requireSession.ts'

const CastVoteSchema = z.object({
  optionIds: z.array(z.string().min(1).max(36)).min(1).max(POLL_OPTIONS_MAX),
  votedAt: z.coerce.date().optional(),
})

const polls = new Hono<ActorEnv>()
  .use(requireSession, requireActor)
  .put('/:pollId/vote', async (c) => {
    const pollId = parseIdParam(c, 'pollId', 'poll')
    const { optionIds, votedAt = new Date() } = await parseJson(c, CastVoteSchema)
    const id = makeKeyedId('poll_vote', pollId, c.var.actor.userId)

    await c.var.db.transaction().execute((trx) => castVote(trx, c.var.actor, { id, pollId, optionIds, votedAt }))

    return c.body(null, 204)
  })
  .delete('/:pollId/vote', async (c) => {
    const pollId = parseIdParam(c, 'pollId', 'poll')

    await c.var.db.transaction().execute((trx) => retractVote(trx, c.var.actor, { pollId }))

    return c.body(null, 204)
  })
  .post('/:pollId/close', async (c) => {
    const pollId = parseIdParam(c, 'pollId', 'poll')

    const poll = await c.var.db.transaction().execute((trx) => closePoll(trx, c.var.actor, { pollId }))

    return c.json({ poll })
  })

export default polls
