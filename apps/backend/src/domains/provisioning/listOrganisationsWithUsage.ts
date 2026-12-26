import { getOrganisationRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import { type ExpressionBuilder, sql } from 'kysely'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import type { Database } from '../../database/types.ts'

type ListOrganisationsWithUsage = {
  organisationIds?: string[]
  limit: number
  afterId?: string
}

/**
 * Lists organisations with their read-only state, owners' email addresses and usage, for the billing service to
 * reconcile. Reads no messages. Pages by id.
 */
const listOrganisationsWithUsage = async (
  db: DatabaseExecutor,
  { organisationIds, limit, afterId }: ListOrganisationsWithUsage,
) =>
  db
    .selectFrom('app.organisation')
    .select((eb) => [
      'app.organisation.id',
      'app.organisation.name',
      'app.organisation.handle',
      'app.organisation.read_only_at',
      'app.organisation.external_id',
      'app.organisation.created_at',
      eb
        .selectFrom('sync.organisation_member')
        .select((inner) => inner.fn.countAll<number>().as('count'))
        .whereRef('sync.organisation_member.organisation_id', '=', 'app.organisation.id')
        .as('member_count'),
      eb
        .selectFrom('app.workspace')
        .select((inner) => inner.fn.countAll<number>().as('count'))
        .whereRef('app.workspace.organisation_id', '=', 'app.organisation.id')
        .where('app.workspace.deleted_at', 'is', null)
        .as('workspace_count'),
      eb
        .selectFrom('app.stored_file')
        .select(sql<number>`coalesce(sum(size_bytes), 0)::bigint`.as('bytes'))
        .whereRef('app.stored_file.organisation_id', '=', 'app.organisation.id')
        .where('app.stored_file.deleted_at', 'is', null)
        .as('stored_bytes'),
      eb
        .selectFrom('sync.organisation_member')
        .innerJoin('app.user', 'app.user.id', 'sync.organisation_member.user_id')
        .select(sql<string[]>`coalesce(array_agg(app.user.email ORDER BY app.user.email), '{}')`.as('emails'))
        .whereRef('sync.organisation_member.organisation_id', '=', 'app.organisation.id')
        .where('sync.organisation_member.role', 'in', getOrganisationRolesAllowing('organisation.manage_owners'))
        .where('app.user.email', 'is not', null)
        .as('owner_emails'),

      // Activity, from when each member's sessions were last used, in this organisation or another they belong to
      activePeopleSince(eb, '7 days').as('active_people_7d'),
      activePeopleSince(eb, '30 days').as('active_people_30d'),
      eb
        .selectFrom('sync.organisation_member')
        .innerJoin('app.session', 'app.session.user_id', 'sync.organisation_member.user_id')
        .select((inner) => inner.fn.max('app.session.last_used_at').as('at'))
        .whereRef('sync.organisation_member.organisation_id', '=', 'app.organisation.id')
        .as('last_active_at'),
      // Counted, deleted ones too, as every message sent is activity; never read
      eb
        .selectFrom('sync.message')
        .innerJoin('app.workspace', 'app.workspace.id', 'sync.message.workspace_id')
        .select((inner) => inner.fn.countAll<number>().as('count'))
        .whereRef('app.workspace.organisation_id', '=', 'app.organisation.id')
        .where('sync.message.created_at', '>', sql<Date>`now() - interval '30 days'`)
        .as('messages_30d'),
    ])
    .where('app.organisation.deleted_at', 'is', null)
    .$if(Boolean(organisationIds), (query) => query.where('app.organisation.id', 'in', organisationIds ?? []))
    .$if(Boolean(afterId), (query) => query.where('app.organisation.id', '>', afterId ?? ''))
    .orderBy('app.organisation.id')
    .limit(limit)
    .execute()

export default listOrganisationsWithUsage

const activePeopleSince = (eb: ExpressionBuilder<Database, 'app.organisation'>, interval: '7 days' | '30 days') =>
  eb
    .selectFrom('sync.organisation_member')
    .select((inner) => inner.fn.countAll<number>().as('count'))
    .whereRef('sync.organisation_member.organisation_id', '=', 'app.organisation.id')
    .where((inner) =>
      inner.exists(
        inner
          .selectFrom('app.session')
          .select(sql`1`.as('one'))
          .whereRef('app.session.user_id', '=', 'sync.organisation_member.user_id')
          .where('app.session.last_used_at', '>', sql<Date>`now() - ${sql.lit(interval)}::interval`),
      ),
    )
