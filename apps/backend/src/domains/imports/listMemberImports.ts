import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import { sql } from 'kysely'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import { MEMBER_IMPORTS_LISTED } from '../../limits.ts'

/**
 * A workspace's latest imports, newest first: who ran each, when, and how many of its rows went in or were refused.
 * Never their slips, which only readMemberImport hands over.
 */
const listMemberImports = async (db: DatabaseExecutor, actor: Actor, { workspaceId }: { workspaceId: string }) => {
  const workspace = await db
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  const target = { type: 'workspace', organisationId: workspace.organisation_id, workspaceId } as const
  if (!can(actor, 'member.invite', target) && !can(actor, 'member.manage_accounts', target)) {
    throw new ForbiddenError()
  }

  return db
    .selectFrom('app.member_import')
    .leftJoin('app.user', 'app.user.id', 'app.member_import.created_by_user_id')
    .select([
      'app.member_import.id',
      'app.member_import.created_at',
      'app.member_import.finished_at',
      'app.user.name as created_by_name',
      sql<number>`jsonb_array_length(app.member_import.rows)`.as('row_count'),
      sql<number>`(
        select count(*)::int from jsonb_array_elements(app.member_import.results) as result
        where (result->>'ok')::boolean
      )`.as('ok_count'),
      sql<number>`(
        select count(*)::int from jsonb_array_elements(app.member_import.results) as result
        where not (result->>'ok')::boolean
      )`.as('refused_count'),
    ])
    .where('app.member_import.workspace_id', '=', workspaceId)
    .orderBy('app.member_import.created_at', 'desc')
    .limit(MEMBER_IMPORTS_LISTED)
    .execute()
}

export default listMemberImports
