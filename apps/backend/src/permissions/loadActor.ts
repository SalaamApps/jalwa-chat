import type { Actor, ActorOrganisation, ActorRoom, ActorWorkspace } from '@jalwa/shared/permissions/Actor'
import type { Kysely, Transaction } from 'kysely'

import type { Database } from '../database/types.ts'

/**
 * Loads every fact `can` needs about a person, in one round of queries. Runs once per request or upload batch. An
 * action that changes the actor's own access loads them again.
 */
const loadActor = async (db: Kysely<Database> | Transaction<Database>, userId: string): Promise<Actor> => {
  const [organisationRows, workspaceRows] = await Promise.all([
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
        'sync.workspace_member.role',
        'sync.workspace_member.expires_at',
      ])
      .where('sync.workspace_member.user_id', '=', userId)
      .where('app.workspace.deleted_at', 'is', null)
      .execute(),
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
      { organisationId: row.organisation_id, role: row.role, expiresAt: row.expires_at },
    ]),
  )
  const rooms = new Map<string, ActorRoom>()

  return { userId, organisations, workspaces, rooms }
}

export default loadActor
