import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'

// Checks a workspace belongs to the organisation, so a label is never made in one organisation for another's workspace
const findWorkspaceOfOrganisationOrFail = async (
  trx: Transaction<Database>,
  { organisationId, workspaceId }: { organisationId: string; workspaceId: string },
) => {
  const workspace = await trx
    .selectFrom('app.workspace')
    .select('id')
    .where('id', '=', workspaceId)
    .where('organisation_id', '=', organisationId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  return workspace
}

export default findWorkspaceOfOrganisationOrFail
