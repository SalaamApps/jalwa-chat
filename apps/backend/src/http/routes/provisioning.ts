import { EMAIL_MAX_LENGTH } from '@jalwa/shared/limits'
import { Hono } from 'hono'
import { z } from 'zod'

import setOrganisationReadOnly from '../../domains/organisations/setOrganisationReadOnly.ts'
import listOrganisationsWithUsage from '../../domains/provisioning/listOrganisationsWithUsage.ts'
import provisionOrganisation from '../../domains/provisioning/provisionOrganisation.ts'
import ExternalIdTakenError from '../../errors/ExternalIdTakenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import ValidationError from '../../errors/ValidationError.ts'
import type { AppEnv } from '../app.ts'
import parseIdParam from '../parseIdParam.ts'
import parseJson from '../parseJson.ts'
import requireProvisioningKey from '../requireProvisioningKey.ts'
import { HandleSchema, IdSchema, NameSchema, TimeZoneSchema } from '../validators.ts'

const ProvisionOrganisationSchema = z.object({
  name: NameSchema,
  handle: HandleSchema,
  ownerEmail: z.email().max(EMAIL_MAX_LENGTH),
  timeZone: TimeZoneSchema,
  // The billing service's subscription id, so asking again for the same one gives the same organisation
  externalId: z.string().trim().min(1).max(200).optional(),
})

const ListSchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  after: IdSchema.optional(),
})

/**
 * Routes for the hosted service's private billing service. They create organisations, list them with their usage,
 * and make one read-only. Nothing about plans, prices or payment is here, and nothing reads messages.
 */
const createProvisioningRoutes = ({ apiKey }: { apiKey: string }) =>
  new Hono<AppEnv>()
    .use(requireProvisioningKey(apiKey))
    .post('/organisations', async (c) => {
      const input = await parseJson(c, ProvisionOrganisationSchema)

      const provision = () => c.var.db.transaction().execute((trx) => provisionOrganisation(trx, input))
      // A request made the same organisation at the same moment; asking again gives it back
      const { isNew, ...result } = await provision().catch((error: unknown) => {
        if (error instanceof ExternalIdTakenError) return provision()
        throw error
      })

      return c.json(result, isNew ? 201 : 200)
    })
    .get('/organisations', async (c) => {
      const query = ListSchema.safeParse(c.req.query())
      if (!query.success) throw ValidationError.fromZodError(query.error)
      const { limit, after } = query.data

      const organisations = await listOrganisationsWithUsage(c.var.db, { limit, afterId: after })

      return c.json({ organisations, next: organisations.length === limit ? organisations.at(-1)?.id : null })
    })
    .get('/organisations/:organisationId', async (c) => {
      const organisationId = parseIdParam(c, 'organisationId', 'organisation')

      const [organisation] = await listOrganisationsWithUsage(c.var.db, { organisationIds: [organisationId], limit: 1 })
      if (!organisation) throw new NotFoundError('organisation')

      return c.json({ organisation })
    })
    .put('/organisations/:organisationId/read-only', async (c) => {
      const organisationId = parseIdParam(c, 'organisationId', 'organisation')

      const readOnlyAt = await c.var.db
        .transaction()
        .execute((trx) => setOrganisationReadOnly(trx, { organisationId, readOnly: true }))

      return c.json({ readOnlyAt })
    })
    .delete('/organisations/:organisationId/read-only', async (c) => {
      const organisationId = parseIdParam(c, 'organisationId', 'organisation')

      await c.var.db.transaction().execute((trx) => setOrganisationReadOnly(trx, { organisationId, readOnly: false }))

      return c.json({ readOnlyAt: null })
    })

export default createProvisioningRoutes
