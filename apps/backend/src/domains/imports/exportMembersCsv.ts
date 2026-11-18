import { LabelAppliesTo } from '@jalwa/shared/labels'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { sql } from 'kysely'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import assertCan from '../../permissions/assertCan.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import { writeCsv } from './parseCsv.ts'
import { MEMBER_CSV_COLUMNS } from './prepareMemberImport.ts'

/**
 * Everyone in a workspace as a CSV, in the columns an import reads: name, email, username, role, guest end date and
 * labels for people, by name. Rooms are left empty, since a person's rooms come from many places.
 */
const exportMembersCsv = async (db: DatabaseExecutor, actor: Actor, { workspaceId }: { workspaceId: string }) => {
  const workspace = await db
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  assertCan(actor, 'member.list', { type: 'workspace', organisationId: workspace.organisation_id, workspaceId })

  const members = await db
    .selectFrom('sync.workspace_member')
    .innerJoin('app.user', 'app.user.id', 'sync.workspace_member.user_id')
    .innerJoin('sync.organisation_member', (join) =>
      join
        .onRef('sync.organisation_member.user_id', '=', 'sync.workspace_member.user_id')
        .onRef('sync.organisation_member.organisation_id', '=', 'sync.workspace_member.organisation_id'),
    )
    .select([
      'app.user.name',
      'app.user.email',
      'sync.organisation_member.username',
      'sync.workspace_member.role',
      'sync.workspace_member.expires_at',
      (eb) =>
        eb
          .selectFrom('app.person_label')
          .innerJoin('sync.label', 'sync.label.id', 'app.person_label.label_id')
          .select(sql<string>`coalesce(string_agg(sync.label.name, '; ' ORDER BY sync.label.name), '')`.as('names'))
          .whereRef('app.person_label.user_id', '=', 'sync.workspace_member.user_id')
          .where('sync.label.applies_to', '=', LabelAppliesTo.people)
          .where('sync.label.archived_at', 'is', null)
          .where((inner) =>
            inner.or([
              inner('sync.label.workspace_id', 'is', null),
              inner('sync.label.workspace_id', '=', workspaceId),
            ]),
          )
          .as('labels'),
    ])
    .where('sync.workspace_member.workspace_id', '=', workspaceId)
    .where('sync.workspace_member.via_ownership', '=', false)
    .orderBy('app.user.name')
    .execute()

  return writeCsv([
    [...MEMBER_CSV_COLUMNS],
    ...members.map((member) => [
      member.name ?? '',
      member.email ?? '',
      member.username ?? '',
      member.role,
      member.expires_at?.toISOString().slice(0, 10) ?? '',
      member.labels ?? '',
      '',
    ]),
  ])
}

export default exportMembersCsv
