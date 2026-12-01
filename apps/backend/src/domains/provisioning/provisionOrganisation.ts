import { OrganisationRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import enqueue from '../../jobs/enqueue.ts'
import sendEmailJob from '../../jobs/kinds/sendEmailJob.ts'
import normaliseEmail from '../accounts/normaliseEmail.ts'
import createOrganisation from '../organisations/createOrganisation.ts'
import projectUserProfile from '../accounts/projectUserProfile.ts'

type ProvisionOrganisation = {
  name: string
  handle: string
  ownerEmail: string
  timeZone: string
  externalId?: string
}

/**
 * Makes an organisation for the hosted service's billing service, with its first owner found or made by email and a
 * first workspace named after it. Emails the owner to sign in. With an `externalId` it has made one for already, it
 * gives that one back, `isNew` false, and emails nobody, so the billing service can safely ask again.
 */
const provisionOrganisation = async (
  trx: Transaction<Database>,
  { name, handle, ownerEmail, timeZone, externalId }: ProvisionOrganisation,
) => {
  const email = normaliseEmail(ownerEmail)

  const existing = externalId ? await findProvisioned(trx, externalId) : null
  if (existing) return { ...existing, isNew: false }

  await trx
    .insertInto('app.user')
    .values({ email })
    .onConflict((conflict) => conflict.column('email').where('email', 'is not', null).doNothing())
    .execute()
  const owner = await trx
    .selectFrom('app.user')
    .select('id')
    .where('email', '=', email)
    .where('deleted_at', 'is', null)
    .executeTakeFirstOrThrow()
  await projectUserProfile(trx, owner.id)

  const result = await createOrganisation(trx, {
    ownerUserId: owner.id,
    name,
    handle,
    externalId,
    workspace: { name, timeZone },
  })

  await enqueue(trx, sendEmailJob, {
    to: email,
    subject: `${name} is ready on Jalwa`,
    text: `${name} is ready on Jalwa. Sign in with this email address to start.`,
  })

  return { ...result, ownerUserId: owner.id, isNew: true }
}

export default provisionOrganisation

// An organisation made before for the same outside id, with its first workspace and first owner
const findProvisioned = async (trx: Transaction<Database>, externalId: string) => {
  const organisation = await trx
    .selectFrom('app.organisation')
    .selectAll()
    .where('external_id', '=', externalId)
    .executeTakeFirst()
  if (!organisation) return null

  const workspace = await trx
    .selectFrom('app.workspace')
    .selectAll()
    .where('organisation_id', '=', organisation.id)
    .orderBy('created_at')
    .orderBy('id')
    .executeTakeFirst()
  const owner = await trx
    .selectFrom('sync.organisation_member')
    .select('user_id')
    .where('organisation_id', '=', organisation.id)
    .where('role', '=', OrganisationRole.owner)
    .orderBy('created_at')
    .orderBy('id')
    .executeTakeFirst()
  // Its first workspace or owner may be gone by now, which mustn't fail a retry that only needs the organisation
  return { organisation, workspace: workspace ?? null, ownerUserId: owner?.user_id ?? null }
}
