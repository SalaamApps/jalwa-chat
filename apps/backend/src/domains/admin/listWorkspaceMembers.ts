import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import { sql } from 'kysely'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'

/**
 * The People screen: everyone in a workspace, with what an admin needs to manage them. Read over HTTP when the screen
 * opens, never synced, so giving a role `member.list` changes no stream.
 */
const listWorkspaceMembers = async (db: DatabaseExecutor, actor: Actor, { workspaceId }: { workspaceId: string }) => {
  const workspace = await db
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  if (!can(actor, 'member.list', { type: 'workspace', organisationId: workspace.organisation_id, workspaceId })) {
    throw new ForbiddenError()
  }

  return db
    .selectFrom('sync.workspace_member')
    .innerJoin('app.user', 'app.user.id', 'sync.workspace_member.user_id')
    .innerJoin('sync.organisation_member', (join) =>
      join
        .onRef('sync.organisation_member.user_id', '=', 'sync.workspace_member.user_id')
        .onRef('sync.organisation_member.organisation_id', '=', 'sync.workspace_member.organisation_id'),
    )
    .select([
      'app.user.id',
      'app.user.name',
      'app.user.preferred_name',
      'app.user.title',
      'app.user.email',
      'sync.workspace_member.role',
      'sync.workspace_member.via_ownership',
      'sync.workspace_member.linked_to_user_id',
      'sync.workspace_member.expires_at',
      'sync.workspace_member.created_at as joined_at',
      'sync.organisation_member.role as organisation_role',
      'sync.organisation_member.managed',
      'sync.organisation_member.username',
      'sync.organisation_member.status',
      // Their labels for people of this workspace and the organisation, for admins in this workspace
      (eb) =>
        eb
          .selectFrom('app.person_label')
          .innerJoin('sync.label', 'sync.label.id', 'app.person_label.label_id')
          .select(sql<string[]>`coalesce(json_agg(sync.label.id), '[]'::json)`.as('ids'))
          .whereRef('app.person_label.user_id', '=', 'sync.workspace_member.user_id')
          .whereRef('app.person_label.organisation_id', '=', 'sync.workspace_member.organisation_id')
          .where((inner) =>
            inner.or([
              inner('sync.label.workspace_id', 'is', null),
              inner('sync.label.workspace_id', '=', workspaceId),
            ]),
          )
          .as('label_ids'),
    ])
    .where('sync.workspace_member.workspace_id', '=', workspaceId)
    .orderBy('app.user.name')
    .execute()
}

export default listWorkspaceMembers
