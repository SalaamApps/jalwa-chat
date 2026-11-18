import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'

/**
 * How far an import has got, with each row's result. The sign-in slips of managed accounts it made go to the admin
 * who ran it, once, after it finishes, and are then wiped. Anyone else who may invite or manage accounts there sees
 * the results without them.
 */
const readMemberImport = (
  db: Kysely<Database>,
  actor: Actor,
  { workspaceId, importId }: { workspaceId: string; importId: string },
) =>
  db.transaction().execute(async (trx) => {
    const memberImport = await trx
      .selectFrom('app.member_import')
      .selectAll()
      .where('id', '=', importId)
      .where('workspace_id', '=', workspaceId)
      .forUpdate()
      .executeTakeFirst()
    if (!memberImport) throw new NotFoundError('import')
    const target = { type: 'workspace', organisationId: memberImport.organisation_id, workspaceId } as const
    if (!can(actor, 'member.invite', target) && !can(actor, 'member.manage_accounts', target)) {
      throw new ForbiddenError()
    }

    const handsOverSlips =
      memberImport.finished_at !== null &&
      memberImport.slips_read_at === null &&
      memberImport.created_by_user_id === actor.userId
    const withoutSlips = memberImport.results.map((result) => (result.ok ? { ...result, slip: null } : result))
    if (handsOverSlips) {
      await trx
        .updateTable('app.member_import')
        .set({ slips_read_at: new Date(), results: JSON.stringify(withoutSlips) })
        .where('id', '=', importId)
        .execute()
    }

    return {
      id: memberImport.id,
      rowCount: memberImport.rows.length,
      finishedAt: memberImport.finished_at,
      results: handsOverSlips ? memberImport.results : withoutSlips,
    }
  })

export default readMemberImport
