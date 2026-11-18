import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { CHIP_LABELS_MAX, GROUPING_GROUPS_MAX, QUICK_REACTIONS_MAX } from '@jalwa/shared/limits'
import { DigestFrequency, NotificationLevel } from '@jalwa/shared/preferences'
import { Hono } from 'hono'
import { z } from 'zod'

import deleteAccount from '../../domains/accounts/deleteAccount.ts'
import findPendingInvites from '../../domains/members/findPendingInvites.ts'
import setUserPreference from '../../domains/preferences/setUserPreference.ts'
import parseJson from '../parseJson.ts'
import requireActor from '../requireActor.ts'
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

const SetUserPreferenceSchema = z.object({
  defaultNotificationLevel: z.enum(NotificationLevel).optional(),
  digest: z.enum(DigestFrequency).optional(),
  quietHoursStart: z.string().nullable().optional(),
  quietHoursEnd: z.string().nullable().optional(),
  language: z.string().min(2).max(35).nullable().optional(),
  quickReactions: z.array(z.string().min(1).max(32)).max(QUICK_REACTIONS_MAX).nullable().optional(),
  groupingGroupIds: z.array(z.uuid()).max(GROUPING_GROUPS_MAX).nullable().optional(),
  chipLabelIds: z.array(z.uuid()).max(CHIP_LABELS_MAX).nullable().optional(),
  updatedAt: z.coerce.date().optional(),
})

me.put('/preference', requireActor, async (c) => {
  const { updatedAt = new Date(), ...changes } = await parseJson(c, SetUserPreferenceSchema)
  const id = makeKeyedId('user_preference', c.var.actor.userId)

  await c.var.db.transaction().execute((trx) => setUserPreference(trx, c.var.actor, { id, changes, updatedAt }))

  return c.body(null, 204)
})

me.delete('/', requireActor, async (c) => {
  await c.var.db.transaction().execute((trx) => deleteAccount(trx, c.var.actor))

  return c.body(null, 204)
})

export default me
