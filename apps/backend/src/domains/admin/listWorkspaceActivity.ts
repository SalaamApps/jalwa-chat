import type { Actor } from '@jalwa/shared/permissions/Actor'
import { sql } from 'kysely'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import { ACTIVITY_PAGE_SIZE } from '../../limits.ts'
import assertCan from '../../permissions/assertCan.ts'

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

  return db
    .selectFrom('app.audit_event as event')
    .leftJoin('app.user as actor', 'actor.id', 'event.actor_user_id')
    .select([
      'event.id',
      'event.action',
      'event.subject_type',
      'event.subject_id',
      'event.details',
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
    .where((eb) =>
      eb.or([
        eb('event.workspace_id', '=', workspaceId),
        // Organisation-wide events about someone in this workspace, such as a suspension
        eb.and([
          eb('event.organisation_id', '=', workspace.organisation_id),
          eb('event.workspace_id', 'is', null),
          eb('event.subject_type', '=', 'user'),
          eb(
            'event.subject_id',
            'in',
            eb.selectFrom('sync.workspace_member').select('user_id').where('workspace_id', '=', workspaceId),
          ),
        ]),
      ]),
    )
    .$if(beforeId !== undefined, (query) => query.where('event.id', '<', beforeId ?? ''))
    .orderBy('event.id', 'desc')
    .limit(ACTIVITY_PAGE_SIZE)
    .execute()
}

export default listWorkspaceActivity
