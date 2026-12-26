import type { Actor, ActorOrganisation, ActorRoom, ActorWorkspace } from '@jalwa/shared/permissions/Actor'
import actionsOf from '@jalwa/shared/permissions/actionsOf'
import type { Kysely, Transaction } from 'kysely'

import type { Database } from '../database/types.ts'

/**
 * Loads every fact `can` needs about a person, in one round of queries. Runs once per request or upload batch. An
 * action that changes the actor's own access loads them again.
 */
const loadActor = async (db: Kysely<Database> | Transaction<Database>, userId: string): Promise<Actor> => {
  const [organisationRows, workspaceRows, roomRows, periodRows] = await Promise.all([
    db
      .selectFrom('sync.organisation_member')
      .innerJoin('app.organisation', 'app.organisation.id', 'sync.organisation_member.organisation_id')
      .select([
        'sync.organisation_member.organisation_id',
        'sync.organisation_member.role',
        'sync.organisation_member.status',
        'app.organisation.read_only_at',
      ])
      .where('sync.organisation_member.user_id', '=', userId)
      .where('app.organisation.deleted_at', 'is', null)
      .execute(),
    db
      .selectFrom('sync.workspace_member')
      .innerJoin('app.workspace', 'app.workspace.id', 'sync.workspace_member.workspace_id')
      .select([
        'sync.workspace_member.workspace_id',
        'sync.workspace_member.organisation_id',
        'sync.workspace_member.role_actions',
        'sync.workspace_member.role_reach',
        'sync.workspace_member.expires_at',
        'sync.workspace_member.support_enabled',
      ])
      .where('sync.workspace_member.user_id', '=', userId)
      .where('app.workspace.deleted_at', 'is', null)
      .execute(),
    db
      .selectFrom('sync.room_member')
      .innerJoin('app.room', 'app.room.id', 'sync.room_member.room_id')
      .select(['sync.room_member.room_id', 'sync.room_member.workspace_id', 'sync.room_member.role'])
      .where('sync.room_member.user_id', '=', userId)
      .where('sync.room_member.left_at', 'is', null)
      .where('app.room.deleted_at', 'is', null)
      .execute(),
    db.selectFrom('sync.member_period').select(['room_id', 'room_period_id']).where('user_id', '=', userId).execute(),
  ])

  const organisations = new Map<string, ActorOrganisation>(
    organisationRows.map((row) => [
      row.organisation_id,
      { role: row.role, status: row.status, readOnlyAt: row.read_only_at },
    ]),
  )
  const workspaces = new Map<string, ActorWorkspace>(
    workspaceRows.map((row) => [
      row.workspace_id,
      {
        organisationId: row.organisation_id,
        actions: actionsOf(row.role_actions),
        reach: row.role_reach,
        expiresAt: row.expires_at,
        supportEnabled: row.support_enabled,
      },
    ]),
  )
  const periodsByRoomId = Map.groupBy(periodRows, (row) => row.room_id)
  const rooms = new Map<string, ActorRoom>(
    roomRows.map((row) => {
      const periods = periodsByRoomId.get(row.room_id)
      const periodIds = periods ? new Set(periods.map((period) => period.room_period_id)) : null
      return [row.room_id, { workspaceId: row.workspace_id, role: row.role, periodIds }]
    }),
  )

  return { userId, organisations, workspaces, rooms }
}

export default loadActor
