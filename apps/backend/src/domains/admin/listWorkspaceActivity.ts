import type { Actor } from '@jalwa/shared/permissions/Actor'
import { sql } from 'kysely'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import { ACTIVITY_PAGE_SIZE } from '../../limits.ts'
import assertCan from '../../permissions/assertCan.ts'
import reachedRoomIds from '../../permissions/reachedRoomIds.ts'
import reachedUserIds from '../../permissions/reachedUserIds.ts'

type ListWorkspaceActivity = {
  workspaceId: string
  // The page after this event, newest first. Ids are uuidv7, so they sort by when they were made.
  beforeId?: string
}

/**
 * The activity log: who changed what in a workspace, and what was done to its people across the organisation, such as
 * a suspension, from the audit log. Names are joined in as they are now, so a deleted account has none.
 */
const listWorkspaceActivity = async (
  db: DatabaseExecutor,
  actor: Actor,
  { workspaceId, beforeId }: ListWorkspaceActivity,
) => {
  const workspace = await db
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  assertCan(actor, 'activity.read', { type: 'workspace', organisationId: workspace.organisation_id, workspaceId })
  // A role that reaches only some people sees what happened to them and in the rooms they're in
  const reachedUsers = reachedUserIds(db, actor, { organisationId: workspace.organisation_id, workspaceId })
  const reachedRooms = reachedRoomIds(actor, workspaceId) ?? []

  // Two queries, each an index read newest first, then merged: one ordered index can't serve an OR
  const eventsQuery = db
    .selectFrom('app.audit_event as event')
    .leftJoin('app.user as actor', 'actor.id', 'event.actor_user_id')
    .select([
      'event.id',
      'event.action',
      'event.subject_type',
      'event.subject_id',
      'event.actor_user_id',
      'event.created_at',
      sql<string | null>`coalesce(actor.name, actor.email)`.as('actor_name'),
      sql<string | null>`CASE event.subject_type
        WHEN 'user' THEN (SELECT coalesce(name, email) FROM app.user WHERE id = event.subject_id)
        WHEN 'room' THEN (SELECT name FROM app.room WHERE id = event.subject_id)
        WHEN 'label' THEN (SELECT name FROM sync.label WHERE id = event.subject_id)
        WHEN 'label_group' THEN (SELECT name FROM sync.label_group WHERE id = event.subject_id)
        WHEN 'invite' THEN (SELECT email FROM app.invite WHERE id = event.subject_id)
        WHEN 'workspace' THEN (SELECT name FROM app.workspace WHERE id = event.subject_id)
      END`.as('subject_name'),
    ])
    .$if(beforeId !== undefined, (query) => query.where('event.id', '<', beforeId ?? ''))
    .$call((query) =>
      reachedUsers
        ? query.where((eb) =>
            eb.or([
              eb.and([eb('event.subject_type', '=', 'user'), eb('event.subject_id', 'in', reachedUsers)]),
              eb.and([
                eb('event.subject_type', '=', 'room'),
                sql<boolean>`event.subject_id = ANY(${reachedRooms}::uuid[])`,
              ]),
            ]),
          )
        : query,
    )
    .orderBy('event.id', 'desc')
    .limit(ACTIVITY_PAGE_SIZE)

  const [inWorkspace, toItsPeople] = await Promise.all([
    eventsQuery.where('event.workspace_id', '=', workspaceId).execute(),
    // Organisation-wide events about someone in this workspace, such as a suspension
    eventsQuery
      .where('event.organisation_id', '=', workspace.organisation_id)
      .where('event.workspace_id', 'is', null)
      .where('event.subject_type', '=', 'user')
      .where((eb) =>
        eb(
          'event.subject_id',
          'in',
          eb.selectFrom('sync.workspace_member').select('user_id').where('workspace_id', '=', workspaceId),
        ),
      )
      .execute(),
  ])

  // Uuids sort the same as their text, so the newest of both come first
  return [...inWorkspace, ...toItsPeople]
    .toSorted((first, second) => second.id.localeCompare(first.id))
    .slice(0, ACTIVITY_PAGE_SIZE)
}

export default listWorkspaceActivity
