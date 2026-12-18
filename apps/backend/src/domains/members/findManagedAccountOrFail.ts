import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertMayManageAccounts from './assertMayManageAccounts.ts'

type FindManagedAccountOrFail = {
  organisationId: string
  userId: string
}

// Finds a managed account of the organisation that the actor may manage: an admin of any workspace it is in may
const findManagedAccountOrFail = async (
  trx: Transaction<Database>,
  actor: Actor,
  { organisationId, userId }: FindManagedAccountOrFail,
) => {
  const account = await trx
    .selectFrom('sync.organisation_member')
    .innerJoin('app.organisation', 'app.organisation.id', 'sync.organisation_member.organisation_id')
    .select(['sync.organisation_member.username', 'app.organisation.handle'])
    .where('sync.organisation_member.organisation_id', '=', organisationId)
    .where('sync.organisation_member.user_id', '=', userId)
    .where('sync.organisation_member.managed', '=', true)
    .executeTakeFirst()
  if (!account?.username) throw new NotFoundError('account')

  await assertMayManageAccounts(trx, actor, { organisationId, userId })

  return { username: account.username, handle: account.handle }
}

export default findManagedAccountOrFail
