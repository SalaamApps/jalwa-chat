import { LabelAppliesTo, LabelAudience } from '@jalwa/shared/labels'
import { MEMBER_CSV_COLUMNS } from '@jalwa/shared/memberCsv'
import { getOrganisationRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import { RoomKind, RoomMemberSource } from '@jalwa/shared/rooms'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { sql } from 'kysely'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import assertCan from '../../permissions/assertCan.ts'
import reachedRoomIds from '../../permissions/reachedRoomIds.ts'
import reachedUserIds from '../../permissions/reachedUserIds.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import { writeCsv } from './parseCsv.ts'

// Owners run every workspace of the organisation, by what their role allows
const OWNER_ROLES = getOrganisationRolesAllowing('organisation.manage_owners')

/**
 * Everyone in a workspace as a CSV, in the columns an import reads: name, email, username, role, guest end date,
 * labels for people and the rooms they were added to themselves, by name, and the email, or username, of whoever looks after a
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
  const reachedUsers = reachedUserIds(db, actor, { organisationId: workspace.organisation_id, workspaceId })
  const reachedRooms = reachedRoomIds(actor, workspaceId)

  const members = await db
    .selectFrom('sync.workspace_member')
    .innerJoin('app.user', 'app.user.id', 'sync.workspace_member.user_id')
    .innerJoin('sync.organisation_member', (join) =>
      join
        .onRef('sync.organisation_member.user_id', '=', 'sync.workspace_member.user_id')
        .onRef('sync.organisation_member.organisation_id', '=', 'sync.workspace_member.organisation_id'),
    )
    .innerJoin('app.role', 'app.role.id', 'sync.workspace_member.role_id')
    .select([
      'app.user.name',
      'app.user.email',
      'sync.organisation_member.username',
      'app.role.name as role_name',
      'sync.workspace_member.expires_at',
      'sync.organisation_member.role as organisation_role',
      (eb) =>
        eb
          .selectFrom('app.user as main')
          .innerJoin('sync.organisation_member as main_member', (join) =>
            join
              .onRef('main_member.user_id', '=', 'main.id')
              .onRef('main_member.organisation_id', '=', 'sync.workspace_member.organisation_id'),
          )
          // The username of a parent with a managed account of their own
          .select(sql<string | null>`coalesce(main.email, main_member.username)`.as('looked_after_by'))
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
          .$call((inner) =>
            reachedRooms ? inner.where(sql<boolean>`app.room.id = ANY(${reachedRooms}::uuid[])`) : inner,
          )
          .as('rooms'),
      (eb) =>
        eb
          .selectFrom('app.person_label')
          .innerJoin('sync.label', 'sync.label.id', 'app.person_label.label_id')
          .select(sql<string>`coalesce(string_agg(sync.label.name, '; ' ORDER BY sync.label.name), '')`.as('names'))
          .whereRef('app.person_label.user_id', '=', 'sync.workspace_member.user_id')
          .where('sync.label.applies_to', '=', LabelAppliesTo.people)
          // Labels for admins only reach nobody who sees less than an admin
          .$call((inner) => (reachedUsers ? inner.where('sync.label.audience', '=', LabelAudience.everyone) : inner))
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
    .$call((query) => (reachedUsers ? query.where('sync.workspace_member.user_id', 'in', reachedUsers) : query))
    .orderBy('app.user.name')
    .execute()

  return writeCsv([
    [...MEMBER_CSV_COLUMNS],
    ...members.map((member) => [
      member.name ?? '',
      member.email ?? '',
      member.username ?? '',
      member.role_name,
      member.expires_at?.toISOString().slice(0, 10) ?? '',
      member.labels ?? '',
      member.rooms ?? '',
      member.looked_after_by ?? '',
      OWNER_ROLES.includes(member.organisation_role) ? 'yes' : '',
    ]),
  ])
}

export default exportMembersCsv
