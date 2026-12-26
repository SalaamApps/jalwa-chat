import can from '@jalwa/shared/permissions/can'
import { OWNER_WORKSPACE_ACTIONS } from '@jalwa/shared/permissions/roleActions'
import { RoleReach } from '@jalwa/shared/roles'
import { EMAIL_MAX_LENGTH } from '@jalwa/shared/limits'
import { Hono } from 'hono'
import { z } from 'zod'

import listContentReports from '../../domains/support/listContentReports.ts'
import addEmailToManagedAccount from '../../domains/members/addEmailToManagedAccount.ts'
import resetManagedPassword from '../../domains/members/resetManagedPassword.ts'
import setMemberSuspended from '../../domains/members/setMemberSuspended.ts'
import updateMemberProfile from '../../domains/members/updateMemberProfile.ts'
import addOwner from '../../domains/organisations/addOwner.ts'
import removeOwner from '../../domains/organisations/removeOwner.ts'
import updateOrganisation from '../../domains/organisations/updateOrganisation.ts'
import setBlockedWords from '../../domains/safety/setBlockedWords.ts'
import setArchiveRetention from '../../domains/archive/setArchiveRetention.ts'
import createRole from '../../domains/roles/createRole.ts'
import deleteRole from '../../domains/roles/deleteRole.ts'
import listOrganisationRoles from '../../domains/roles/listOrganisationRoles.ts'
import updateRole from '../../domains/roles/updateRole.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import createOrganisation from '../../domains/organisations/createOrganisation.ts'
import createWorkspace from '../../domains/workspaces/createWorkspace.ts'
import {
  ARCHIVE_RETENTION_DAYS_MAX,
  ARCHIVE_RETENTION_DAYS_MIN,
  BLOCKED_WORD_MAX_LENGTH,
  BLOCKED_WORDS_MAX_COUNT,
  ORGANISATIONS_CREATED_PER_USER,
} from '../../limits.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import parseIdParam from '../parseIdParam.ts'
import parseJson from '../parseJson.ts'
import requireActor, { type ActorEnv } from '../requireActor.ts'
import requireSession from '../requireSession.ts'
import { HandleSchema, IdSchema, NameSchema, ProfileSchema, TimeZoneSchema } from '../validators.ts'

const WorkspaceSchema = z.object({
  name: NameSchema,
  timeZone: TimeZoneSchema,
})

const CreateOrganisationSchema = z.object({
  name: NameSchema,
  handle: HandleSchema,
  workspace: WorkspaceSchema,
})

const AddOwnerSchema = z.object({
  userId: IdSchema,
})

const AddEmailSchema = z.object({
  email: z.email().max(EMAIL_MAX_LENGTH),
})

const UpdateOrganisationSchema = z.object({
  name: NameSchema.optional(),
  handle: HandleSchema.optional(),
  archiveRetentionDays: z.int().min(ARCHIVE_RETENTION_DAYS_MIN).max(ARCHIVE_RETENTION_DAYS_MAX).optional(),
})

const SetBlockedWordsSchema = z.object({
  words: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(BLOCKED_WORD_MAX_LENGTH)
        .regex(/^\S+$/, 'A blocked word is one word, with no spaces'),
    )
    .max(BLOCKED_WORDS_MAX_COUNT),
})

const ROLE_ACTIONS: ReadonlySet<string> = new Set(OWNER_WORKSPACE_ACTIONS)

// Owners give any role, so a role holds only actions an owner has in a workspace, never the organisation's own
const RoleSchema = z
  .object({
    name: NameSchema,
    actions: z
      .array(z.string().refine((action) => ROLE_ACTIONS.has(action), 'A role can’t allow that'))
      .transform((actions) => [...new Set(actions)]),
    reach: z.enum(RoleReach),
  })
  .refine((role) => role.reach === RoleReach.workspace || !role.actions.includes('room.read_all'), {
    message: 'A role that reads every room reaches everyone in the workspace.',
    path: ['reach'],
  })

type OrganisationRoutesOptions = {
  signup: 'open' | 'closed'
}

const createOrganisationRoutes = ({ signup }: OrganisationRoutesOptions) => {
  const organisations = new Hono<ActorEnv>().use(requireSession, requireActor)

  if (signup === 'open') {
    organisations.post('/', async (c) => {
      const input = await parseJson(c, CreateOrganisationSchema)
      await consumeRateLimit(c.var.db, `organisation:create:${c.var.actor.userId}`, ORGANISATIONS_CREATED_PER_USER)

      const result = await c.var.db
        .transaction()
        .execute((trx) => createOrganisation(trx, { ownerUserId: c.var.actor.userId, ...input }))

      return c.json(result, 201)
    })
  }

  organisations.post('/:organisationId/workspaces', async (c) => {
    const organisationId = parseIdParam(c, 'organisationId', 'organisation')
    const input = await parseJson(c, WorkspaceSchema)

    const workspace = await c.var.db
      .transaction()
      .execute((trx) => createWorkspace(trx, c.var.actor, { organisationId, ...input }))

    return c.json({ workspace }, 201)
  })

  organisations.post('/:organisationId/owners', async (c) => {
    const organisationId = parseIdParam(c, 'organisationId', 'organisation')
    const { userId } = await parseJson(c, AddOwnerSchema)

    await c.var.db.transaction().execute((trx) => addOwner(trx, c.var.actor, { organisationId, userId }))

    return c.body(null, 204)
  })

  organisations.delete('/:organisationId/owners/:userId', async (c) => {
    const organisationId = parseIdParam(c, 'organisationId', 'organisation')
    const userId = parseIdParam(c, 'userId', 'owner')

    await c.var.db.transaction().execute((trx) => removeOwner(trx, c.var.actor, { organisationId, userId }))

    return c.body(null, 204)
  })

  organisations.post('/:organisationId/members/:userId/password-reset', async (c) => {
    const organisationId = parseIdParam(c, 'organisationId', 'organisation')
    const userId = parseIdParam(c, 'userId', 'account')

    const result = await c.var.db
      .transaction()
      .execute((trx) => resetManagedPassword(trx, c.var.actor, { organisationId, userId }))

    return c.json(result)
  })

  organisations.put('/:organisationId/members/:userId/email', async (c) => {
    const organisationId = parseIdParam(c, 'organisationId', 'organisation')
    const userId = parseIdParam(c, 'userId', 'account')
    const { email } = await parseJson(c, AddEmailSchema)

    await c.var.db
      .transaction()
      .execute((trx) => addEmailToManagedAccount(trx, c.var.actor, { organisationId, userId, email }))

    return c.body(null, 204)
  })

  organisations.put('/:organisationId/members/:userId/profile', async (c) => {
    const organisationId = parseIdParam(c, 'organisationId', 'organisation')
    const userId = parseIdParam(c, 'userId', 'account')
    const changes = await parseJson(c, ProfileSchema)

    await c.var.db
      .transaction()
      .execute((trx) => updateMemberProfile(trx, c.var.actor, { organisationId, userId, ...changes }))

    return c.body(null, 204)
  })

  for (const [method, suspended] of [
    ['put', true],
    ['delete', false],
  ] as const) {
    organisations[method]('/:organisationId/members/:userId/suspension', async (c) => {
      const organisationId = parseIdParam(c, 'organisationId', 'organisation')
      const userId = parseIdParam(c, 'userId', 'member')

      await c.var.db
        .transaction()
        .execute((trx) => setMemberSuspended(trx, c.var.actor, { organisationId, userId, suspended }))

      return c.body(null, 204)
    })
  }

  organisations.get('/:organisationId', async (c) => {
    const organisationId = parseIdParam(c, 'organisationId', 'organisation')
    if (!can(c.var.actor, 'organisation.edit', { type: 'organisation', organisationId })) throw new ForbiddenError()

    const organisation = await c.var.db
      .selectFrom('app.organisation')
      .select(['name', 'handle', 'archive_retention_days'])
      .where('id', '=', organisationId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst()
    if (!organisation) throw new NotFoundError('organisation')

    return c.json({
      organisation: {
        name: organisation.name,
        handle: organisation.handle,
        archiveRetentionDays: organisation.archive_retention_days,
      },
    })
  })

  organisations.patch('/:organisationId', async (c) => {
    const organisationId = parseIdParam(c, 'organisationId', 'organisation')
    const { name, handle, archiveRetentionDays } = await parseJson(c, UpdateOrganisationSchema)

    const organisation = await c.var.db.transaction().execute(async (trx) => {
      if (archiveRetentionDays !== undefined) {
        await setArchiveRetention(trx, c.var.actor, { organisationId, days: archiveRetentionDays })
      }
      return updateOrganisation(trx, c.var.actor, { organisationId, name, handle })
    })

    return c.json({
      organisation: {
        name: organisation.name,
        handle: organisation.handle,
        archiveRetentionDays: organisation.archive_retention_days,
      },
    })
  })

  organisations.get('/:organisationId/reports', async (c) => {
    const organisationId = parseIdParam(c, 'organisationId', 'organisation')

    return c.json({ reports: await listContentReports(c.var.db, c.var.actor, { organisationId }) })
  })

  organisations.get('/:organisationId/blocked-words', async (c) => {
    const organisationId = parseIdParam(c, 'organisationId', 'organisation')
    if (!can(c.var.actor, 'blocked_word.manage', { type: 'organisation', organisationId })) throw new ForbiddenError()

    const list = await c.var.db
      .selectFrom('app.blocked_word_list')
      .select('words')
      .where('organisation_id', '=', organisationId)
      .executeTakeFirst()

    return c.json({ words: list?.words ?? [] })
  })

  organisations.put('/:organisationId/blocked-words', async (c) => {
    const organisationId = parseIdParam(c, 'organisationId', 'organisation')
    const { words } = await parseJson(c, SetBlockedWordsSchema)

    const saved = await c.var.db
      .transaction()
      .execute((trx) => setBlockedWords(trx, c.var.actor, { organisationId, words }))

    return c.json({ words: saved })
  })

  organisations.get('/:organisationId/roles', async (c) => {
    const organisationId = parseIdParam(c, 'organisationId', 'organisation')

    return c.json({ roles: await listOrganisationRoles(c.var.db, c.var.actor, { organisationId }) })
  })

  organisations.post('/:organisationId/roles', async (c) => {
    const organisationId = parseIdParam(c, 'organisationId', 'organisation')
    const input = await parseJson(c, RoleSchema)

    const role = await c.var.db
      .transaction()
      .execute((trx) => createRole(trx, c.var.actor, { organisationId, ...input }))

    return c.json({ role }, 201)
  })

  organisations.put('/:organisationId/roles/:roleId', async (c) => {
    const organisationId = parseIdParam(c, 'organisationId', 'organisation')
    const roleId = parseIdParam(c, 'roleId', 'role')
    const input = await parseJson(c, RoleSchema)

    const role = await c.var.db
      .transaction()
      .execute((trx) => updateRole(trx, c.var.actor, { organisationId, roleId, ...input }))

    return c.json({ role })
  })

  organisations.delete('/:organisationId/roles/:roleId', async (c) => {
    const organisationId = parseIdParam(c, 'organisationId', 'organisation')
    const roleId = parseIdParam(c, 'roleId', 'role')

    await c.var.db.transaction().execute((trx) => deleteRole(trx, c.var.actor, { organisationId, roleId }))

    return c.body(null, 204)
  })

  return organisations
}

export default createOrganisationRoutes
