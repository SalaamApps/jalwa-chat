import { Hono } from 'hono'

import acceptInvite from '../../domains/members/acceptInvite.ts'
import revokeInvite from '../../domains/members/revokeInvite.ts'
import parseIdParam from '../parseIdParam.ts'
import requireActor, { type ActorEnv } from '../requireActor.ts'
import requireSession from '../requireSession.ts'

const invites = new Hono<ActorEnv>()
  .use(requireSession, requireActor)
  .post('/:inviteId/accept', async (c) => {
    const inviteId = parseIdParam(c, 'inviteId', 'invite')

    const result = await c.var.db
      .transaction()
      .execute((trx) => acceptInvite(trx, { userId: c.var.actor.userId, inviteId }))

    return c.json(result)
  })
  .delete('/:inviteId', async (c) => {
    const inviteId = parseIdParam(c, 'inviteId', 'invite')

    await c.var.db.transaction().execute((trx) => revokeInvite(trx, c.var.actor, { inviteId }))

    return c.body(null, 204)
  })

export default invites
