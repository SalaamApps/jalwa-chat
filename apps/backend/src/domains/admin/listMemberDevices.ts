import { newestAppVersionOf } from '@jalwa/shared/appVersions'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'

type ListMemberDevices = {
  workspaceId: string
  userId: string
}

/**
 * Each install of the app a person is signed in on, newest seen first, with its version and whether it can be sent
 * notifications, for their page in People. With the newest version of each platform anyone in the workspace has, so
 * the page can say which installs are behind. For those with `member.list`, as listWorkspaceMembers.
 */
const listMemberDevices = async (db: DatabaseExecutor, actor: Actor, { workspaceId, userId }: ListMemberDevices) => {
  const member = await db
    .selectFrom('sync.workspace_member')
    .select('organisation_id')
    .where('workspace_id', '=', workspaceId)
    .where('user_id', '=', userId)
    .executeTakeFirst()
  if (!member) throw new NotFoundError('member')
  if (!can(actor, 'member.list', { type: 'workspace', organisationId: member.organisation_id, workspaceId })) {
    throw new ForbiddenError()
  }

  const [devices, versions] = await Promise.all([
    db
      .selectFrom('app.device')
      .innerJoin('app.session', 'app.session.id', 'app.device.session_id')
      .select([
        'app.device.id',
        'app.device.platform',
        'app.device.app_version',
        'app.device.notifications_allowed',
        (eb) => eb('app.device.push_token', 'is not', null).as('has_push_token'),
        'app.device.created_at',
        'app.device.last_seen_at',
      ])
      .where('app.device.user_id', '=', userId)
      .where('app.session.revoked_at', 'is', null)
      .orderBy('app.device.last_seen_at', 'desc')
      .execute(),
    // shortcut: reads every member's devices on each open, fine for a few thousand; keep the newest per platform if slow
    db
      .selectFrom('app.device')
      .innerJoin('app.session', 'app.session.id', 'app.device.session_id')
      .innerJoin('sync.workspace_member', 'sync.workspace_member.user_id', 'app.device.user_id')
      .select(['app.device.platform', 'app.device.app_version'])
      .distinct()
      .where('sync.workspace_member.workspace_id', '=', workspaceId)
      .where('app.session.revoked_at', 'is', null)
      .execute(),
  ])

  const newestVersions = Object.fromEntries(
    Object.entries(Object.groupBy(versions, (row) => row.platform)).map(([platform, rows]) => [
      platform,
      newestAppVersionOf(rows.map((row) => row.app_version)),
    ]),
  )
  return { devices, newestVersions }
}

export default listMemberDevices
