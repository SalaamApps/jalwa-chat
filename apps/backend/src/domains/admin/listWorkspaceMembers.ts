import { LabelAudience } from '@jalwa/shared/labels'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import { sql } from 'kysely'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import reachedUserIds from '../../permissions/reachedUserIds.ts'

/**
 * The People screen: everyone in a workspace, with what an admin needs to manage them, and whether each will actually
 * get messages. Read over HTTP when the screen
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

  // Only workspaces the actor runs too, as another workspace's admins see only their own people
  const runWorkspaceIds = [...actor.workspaces]
    .filter(([id, { organisationId }]) =>
      can(actor, 'member.list', { type: 'workspace', organisationId, workspaceId: id }),
    )
    .map(([id]) => id)

  const reachedUsers = reachedUserIds(db, actor, { organisationId: workspace.organisation_id, workspaceId })
  const members = await db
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
      // Whether a managed account added an address for the digest, without the address, which is theirs
      (eb) => eb('app.user.digest_email', 'is not', null).as('has_digest_email'),
      'sync.workspace_member.role',
      'sync.workspace_member.role_id',
      'sync.workspace_member.role_actions',
      'sync.workspace_member.role_reach',
      (eb) =>
        eb
          .selectFrom('app.role')
          .select('app.role.name')
          .whereRef('app.role.id', '=', 'sync.workspace_member.role_id')
          .as('role_name'),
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
          // Labels for admins only reach nobody who sees less than an admin
          .$call((inner) => (reachedUsers ? inner.where('sync.label.audience', '=', LabelAudience.everyone) : inner))
          .where((inner) =>
            inner.or([
              inner('sync.label.workspace_id', 'is', null),
              inner('sync.label.workspace_id', '=', workspaceId),
            ]),
          )
          .as('label_ids'),
      // The organisation's workspaces they're in, this one among them, of those the actor runs
      (eb) =>
        eb
          .selectFrom('sync.workspace_member as membership')
          .select(sql<string[]>`json_agg(membership.workspace_id)`.as('ids'))
          .whereRef('membership.user_id', '=', 'sync.workspace_member.user_id')
          .whereRef('membership.organisation_id', '=', 'sync.workspace_member.organisation_id')
          .where('membership.workspace_id', 'in', runWorkspaceIds)
          .as('workspace_ids'),
      // Their installs of the app, from live sessions, for member health
      (eb) =>
        eb
          .selectFrom('app.device')
          .innerJoin('app.session', 'app.session.id', 'app.device.session_id')
          .select(
            sql<DeviceSummary>`json_build_object(
              'devices', count(*),
              'reachable', count(*) FILTER (WHERE app.device.push_token IS NOT NULL AND app.device.notifications_allowed),
              'last_seen_at', max(app.device.last_seen_at),
              'app_versions', coalesce(json_agg(DISTINCT app.device.app_version), '[]'::json),
              'first_sync_ms', max(app.device.first_sync_ms),
              'database_bytes', max(app.device.database_bytes)
            )`.as('summary'),
          )
          .whereRef('app.device.user_id', '=', 'sync.workspace_member.user_id')
          .where('app.session.revoked_at', 'is', null)
          .as('devices'),
    ])
    .where('sync.workspace_member.workspace_id', '=', workspaceId)
    .$call((query) => (reachedUsers ? query.where('sync.workspace_member.user_id', 'in', reachedUsers) : query))
    .orderBy('app.user.name')
    .execute()

  return members.map(({ devices, ...member }) => ({ ...member, health: getMemberHealth(devices) }))
}

export default listWorkspaceMembers

type DeviceSummary = {
  devices: number
  reachable: number
  last_seen_at: string | null
  app_versions: string[]
  first_sync_ms: number | null
  database_bytes: number | null
}

const INACTIVE_AFTER_MS = 14 * 24 * 60 * 60 * 1000

/**
 * Whether a person will actually get messages: they have the app, a device that can be pushed to, and they have used
 * it lately. The first that fails is the status, so the screen can say what to fix.
 */
const getMemberHealth = (summary: DeviceSummary | null) => {
  const lastSeenAt = summary?.last_seen_at ? new Date(summary.last_seen_at) : null
  const health = {
    lastSeenAt,
    appVersions: summary?.app_versions ?? [],
    // The largest of their devices, so owners can see when admins' devices hold too much
    firstSyncMs: summary?.first_sync_ms ?? null,
    databaseBytes: summary?.database_bytes ?? null,
  }

  if (!summary?.devices) return { status: 'no_app', ...health }
  if (!summary.reachable) return { status: 'notifications_off', ...health }
  if (!lastSeenAt || Date.now() - lastSeenAt.getTime() > INACTIVE_AFTER_MS) return { status: 'inactive', ...health }
  return { status: 'ok', ...health }
}
