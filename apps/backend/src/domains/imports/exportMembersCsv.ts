import { LabelAppliesTo } from '@jalwa/shared/labels'
import { MEMBER_CSV_COLUMNS } from '@jalwa/shared/memberCsv'
import { getOrganisationRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import { RoomKind, RoomMemberSource } from '@jalwa/shared/rooms'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { sql } from 'kysely'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import assertCan from '../../permissions/assertCan.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import { writeCsv } from './parseCsv.ts'

// Owners run every workspace of the organisation, by what their role allows
const OWNER_ROLES = getOrganisationRolesAllowing('organisation.manage_owners')

/**
 * Everyone in a workspace as a CSV, in the columns an import reads: name, email, username, role, guest end date,
 * labels for people and the rooms they were added to themselves, by name, and the email of whoever looks after a
 * managed account. Rooms their labels or a linked account bring are left out, as the labels bring them again. Owners
 * are in it too, marked, though an import reads past that.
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
      'sync.organisation_member.role as organisation_role',
      (eb) =>
        eb
          .selectFrom('app.user as main')
          .select('main.email')
          .whereRef('main.id', '=', 'sync.workspace_member.linked_to_user_id')
          .as('looked_after_by'),
      (eb) =>
        eb
          .selectFrom('app.room_member_source')
          .innerJoin('app.room', 'app.room.id', 'app.room_member_source.room_id')
          .select(
            sql<string>`coalesce(string_agg(DISTINCT app.room.name, '; ' ORDER BY app.room.name), '')`.as('names'),
          )
          .whereRef('app.room_member_source.user_id', '=', 'sync.workspace_member.user_id')
          .where('app.room_member_source.source', '=', RoomMemberSource.direct)
          .where('app.room.workspace_id', '=', workspaceId)
          .where('app.room.deleted_at', 'is', null)
          .where('app.room.kind', '!=', RoomKind.support)
          .as('rooms'),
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
      member.rooms ?? '',
      member.looked_after_by ?? '',
      OWNER_ROLES.includes(member.organisation_role) ? 'yes' : '',
    ]),
  ])
}

export default exportMembersCsv
