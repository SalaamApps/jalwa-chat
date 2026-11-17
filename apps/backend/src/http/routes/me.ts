import { Hono } from 'hono'

import findPendingInvites from '../../domains/members/findPendingInvites.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import requireSession, { type SessionEnv } from '../requireSession.ts'

const me = new Hono<SessionEnv>().use(requireSession)

me.get('/', async (c) => {
  const user = await c.var.db
    .selectFrom('app.user')
    .select(['id', 'email', 'name', 'preferred_name', 'title'])
    .where('id', '=', c.var.session.userId)
    .executeTakeFirst()

  if (!user) throw new NotFoundError('account')

  const [organisations, workspaces] = await Promise.all([
    c.var.db
      .selectFrom('sync.organisation_member')
      .innerJoin('app.organisation', 'app.organisation.id', 'sync.organisation_member.organisation_id')
      .select([
        'app.organisation.id',
        'app.organisation.name',
        'app.organisation.handle',
        'sync.organisation_member.role',
        'sync.organisation_member.status',
      ])
      .where('sync.organisation_member.user_id', '=', user.id)
      .where('app.organisation.deleted_at', 'is', null)
      .execute(),
    c.var.db
      .selectFrom('sync.workspace_member')
      .innerJoin('app.workspace', 'app.workspace.id', 'sync.workspace_member.workspace_id')
      .select([
        'app.workspace.id',
        'app.workspace.organisation_id',
        'app.workspace.name',
        'sync.workspace_member.role',
        'sync.workspace_member.expires_at',
      ])
      .where('sync.workspace_member.user_id', '=', user.id)
      .where('app.workspace.deleted_at', 'is', null)
      .execute(),
  ])

  return c.json({ user, organisations, workspaces })
})

me.get('/invites', async (c) => {
  const user = await c.var.db
    .selectFrom('app.user')
    .select('email')
    .where('id', '=', c.var.session.userId)
    .executeTakeFirst()

  const invites = user?.email ? await findPendingInvites(c.var.db, user.email) : []
  return c.json({ invites })
})

export default me
