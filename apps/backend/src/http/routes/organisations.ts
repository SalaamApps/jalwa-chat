import { Hono } from 'hono'
import { z } from 'zod'

import resetManagedPassword from '../../domains/members/resetManagedPassword.ts'
import setMemberSuspended from '../../domains/members/setMemberSuspended.ts'
import addOwner from '../../domains/organisations/addOwner.ts'
import createOrganisation from '../../domains/organisations/createOrganisation.ts'
import createWorkspace from '../../domains/workspaces/createWorkspace.ts'
import { ORGANISATIONS_CREATED_PER_USER } from '../../limits.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import parseIdParam from '../parseIdParam.ts'
import parseJson from '../parseJson.ts'
import requireActor, { type ActorEnv } from '../requireActor.ts'
import requireSession from '../requireSession.ts'
import { HandleSchema, IdSchema, NameSchema, TimeZoneSchema } from '../validators.ts'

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

  organisations.post('/:organisationId/members/:userId/password-reset', async (c) => {
    const organisationId = parseIdParam(c, 'organisationId', 'organisation')
    const userId = parseIdParam(c, 'userId', 'account')

    const result = await c.var.db
      .transaction()
      .execute((trx) => resetManagedPassword(trx, c.var.actor, { organisationId, userId }))

    return c.json(result)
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

  return organisations
}

export default createOrganisationRoutes
