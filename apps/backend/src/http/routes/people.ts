import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { Hono } from 'hono'

import hidePerson from '../../domains/safety/hidePerson.ts'
import showPerson from '../../domains/safety/showPerson.ts'
import parseIdParam from '../parseIdParam.ts'
import requireActor, { type ActorEnv } from '../requireActor.ts'
import requireSession from '../requireSession.ts'

const people = new Hono<ActorEnv>()
  .use(requireSession, requireActor)
  .put('/:userId/hidden', async (c) => {
    const hiddenUserId = parseIdParam(c, 'userId', 'person')
    const id = makeKeyedId('hidden_person', c.var.actor.userId, hiddenUserId)

    await c.var.db.transaction().execute((trx) => hidePerson(trx, c.var.actor, { id, hiddenUserId }))

    return c.body(null, 204)
  })
  .delete('/:userId/hidden', async (c) => {
    const hiddenUserId = parseIdParam(c, 'userId', 'person')

    await c.var.db.transaction().execute((trx) => showPerson(trx, c.var.actor, { hiddenUserId }))

    return c.body(null, 204)
  })

export default people
