import type { Actor } from '@jalwa/shared/permissions/Actor'
import { getOrganisationRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import reachesWholeWorkspace from '@jalwa/shared/permissions/reachesWholeWorkspace'
import { sql } from 'kysely'

import type { DatabaseExecutor } from '../database/DatabaseExecutor.ts'

type ReachedUserIds = {
  organisationId: string
  workspaceId: string
}

/**
 * Whom the actor's workspace role reaches, as a query of user ids to filter by, or null for everyone in the
 * workspace. A role whose reach is shared rooms reaches the people they share a room with, the organisation's owners,
 * and themselves, as a manager does.
 *
 * @example
 * const reached = reachedUserIds(db, actor, { organisationId, workspaceId })
 * query.$call((inner) => (reached ? inner.where('user_id', 'in', reached) : inner))
 */
const reachedUserIds = (db: DatabaseExecutor, actor: Actor, { organisationId, workspaceId }: ReachedUserIds) => {
  if (reachesWholeWorkspace(actor, workspaceId)) return null

  return db
    .selectFrom('sync.room_member as theirs')
    .innerJoin('sync.room_member as mine', 'mine.room_id', 'theirs.room_id')
    .select('theirs.user_id')
    .where('mine.user_id', '=', actor.userId)
    .where('mine.left_at', 'is', null)
    .where('theirs.left_at', 'is', null)
    .where('theirs.workspace_id', '=', workspaceId)
    .union(
      db
        .selectFrom('sync.organisation_member')
        .select('user_id')
        .where('organisation_id', '=', organisationId)
        .where('role', 'in', getOrganisationRolesAllowing('organisation.manage_owners')),
    )
    .union(db.selectNoFrom(sql<string>`${actor.userId}::uuid`.as('user_id')))
}

export default reachedUserIds
