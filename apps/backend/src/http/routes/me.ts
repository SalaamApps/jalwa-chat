import { Hono } from 'hono'

import NotFoundError from '../../errors/NotFoundError.ts'
import requireSession, { type SessionEnv } from '../requireSession.ts'

const me = new Hono<SessionEnv>().use(requireSession).get('/', async (c) => {
  const user = await c.var.db
    .selectFrom('app.user')
    .select(['id', 'email', 'name', 'preferred_name', 'title'])
    .where('id', '=', c.var.session.userId)
    .executeTakeFirst()

  if (!user) throw new NotFoundError('account')
  return c.json({ user })
})

export default me
