import type { DevicePlatform } from '@jalwa/shared/devices'
import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import isInQuietHours from './isInQuietHours.ts'

export type PushDevice = { userId: string; platform: DevicePlatform; token: string }

type FindPushDevices = {
  userIds: string[]
  // The workspace whose quiet hours apply, if any
  workspaceId: string | null
  // For @important and reminders a person set for themselves
  ignoreQuietHours: boolean
  now?: Date
}

/**
 * The devices that can be pushed to for these people: of live sessions, allowing notifications, with a push token.
 * Unless told to ignore them, it leaves out devices in the person's quiet hours, kept in the device's own time zone,
 * and in the workspace's, kept in the workspace's.
 */
const findPushDevices = async (
  db: Kysely<Database>,
  { userIds, workspaceId, ignoreQuietHours, now = new Date() }: FindPushDevices,
): Promise<PushDevice[]> => {
  if (userIds.length === 0) return []

  const [devices, preferences, workspace] = await Promise.all([
    db
      .selectFrom('app.device')
      .innerJoin('app.session', 'app.session.id', 'app.device.session_id')
      .select(['app.device.user_id', 'app.device.platform', 'app.device.push_token', 'app.device.time_zone'])
      .where('app.device.user_id', 'in', userIds)
      .where('app.device.notifications_allowed', '=', true)
      .where('app.device.push_token', 'is not', null)
      .where('app.session.revoked_at', 'is', null)
      .execute(),
    ignoreQuietHours
      ? []
      : db
          .selectFrom('sync.user_preference')
          .select(['user_id', 'quiet_hours_start', 'quiet_hours_end'])
          .where('user_id', 'in', userIds)
          .execute(),
    ignoreQuietHours || !workspaceId
      ? undefined
      : db
          .selectFrom('app.workspace')
          .select(['time_zone', 'quiet_hours_start', 'quiet_hours_end'])
          .where('id', '=', workspaceId)
          .executeTakeFirst(),
  ])

  if (
    workspace?.quiet_hours_start &&
    workspace.quiet_hours_end &&
    isInQuietHours(
      { start: workspace.quiet_hours_start, end: workspace.quiet_hours_end, timeZone: workspace.time_zone },
      now,
    )
  ) {
    return []
  }

  const preferenceByUser = new Map(preferences.map((row) => [row.user_id, row]))
  return devices.flatMap((device) => {
    if (!device.push_token) return []
    const { quiet_hours_start: start, quiet_hours_end: end } = preferenceByUser.get(device.user_id) ?? {}
    if (start && end && isInQuietHours({ start, end, timeZone: device.time_zone }, now)) return []
    return [{ userId: device.user_id, platform: device.platform, token: device.push_token }]
  })
}

export default findPushDevices
