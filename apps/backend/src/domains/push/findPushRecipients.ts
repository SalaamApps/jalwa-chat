import { NotificationLevel } from '@jalwa/shared/preferences'
import { RoomKind } from '@jalwa/shared/rooms'
import type { Kysely } from 'kysely'

import type { Database, Message } from '../../database/types.ts'
import isInQuietHours from './isInQuietHours.ts'

export type PushRecipientDevice = {
  userId: string
  platform: Database['app.device']['platform']
  token: string
  important: boolean
}

/**
 * Works out which devices a new message pushes to. Only people who have joined the room and can read the message are
 * asked, and in a support conversation every admin of the workspace too: for a private reply in a task's thread, the person it is about, their main account, the task's sender and
 * the room's reviewers; otherwise whoever reads the room in full or reads the message's history period. From them it
 * leaves out the author, anyone who has already read it, anyone who hid the author, and anyone whose notification
 * level is none, or mentions without being mentioned. A muted room and quiet hours, kept in each device's own time
 * zone, hold a push back unless the message is @important. Only devices of live sessions that allow notifications and
 * have a push token count.
 */
const findPushRecipients = async (
  db: Kysely<Database>,
  message: Message,
  now = new Date(),
): Promise<PushRecipientDevice[]> => {
  const room = await db
    .selectFrom('app.room')
    .select('kind')
    .where('id', '=', message.room_id)
    .executeTakeFirstOrThrow()
  const joined = await db
    .selectFrom('sync.room_member')
    .select(['user_id', 'runs_workspace'])
    .where('room_id', '=', message.room_id)
    .where('left_at', 'is', null)
    .where('user_id', '!=', message.author_user_id)
    .execute()
  // A support conversation reaches every admin of the workspace, who answer it from their inbox without joining
  const admins =
    room.kind === RoomKind.support
      ? await db
          .selectFrom('sync.admin_workspace')
          .select('user_id')
          .where('workspace_id', '=', message.workspace_id)
          .where('user_id', '!=', message.author_user_id)
          .execute()
      : []
  const members = [
    ...joined,
    ...admins
      .filter((admin) => !joined.some((member) => member.user_id === admin.user_id))
      .map((admin) => ({ user_id: admin.user_id, runs_workspace: true })),
  ]
  if (members.length === 0) return []
  const memberIds = members.map((member) => member.user_id)

  const readerIds = new Set(members.filter((member) => member.runs_workspace).map((member) => member.user_id))
  if (message.thread_user_id) {
    const [mainAccounts, reviewers] = await Promise.all([
      db
        .selectFrom('sync.workspace_member')
        .select('linked_to_user_id')
        .where('workspace_id', '=', message.workspace_id)
        .where('user_id', '=', message.thread_user_id)
        .execute(),
      db.selectFrom('sync.admin_room').select('user_id').where('room_id', '=', message.room_id).execute(),
    ])
    for (const userId of [
      message.thread_user_id,
      message.todo_sender_id,
      ...mainAccounts.map((row) => row.linked_to_user_id),
      ...reviewers.map((row) => row.user_id),
    ]) {
      if (userId) readerIds.add(userId)
    }
  } else {
    const readers = await db
      .selectFrom('sync.room_reader')
      .select('user_id')
      .where('room_id', '=', message.room_id)
      .where('user_id', 'in', memberIds)
      .$if(message.room_period_id !== null, (query) =>
        query.union(
          db
            .selectFrom('sync.member_period')
            .select('user_id')
            .where('room_period_id', '=', message.room_period_id ?? '')
            .where('user_id', 'in', memberIds),
        ),
      )
      .execute()
    for (const reader of readers) readerIds.add(reader.user_id)
  }

  const candidateIds = memberIds.filter((userId) => readerIds.has(userId))
  if (candidateIds.length === 0) return []

  const [mentions, roomPreferences, userPreferences, hiders, cursors, devices] = await Promise.all([
    db.selectFrom('app.mention').select(['user_id', 'important']).where('message_id', '=', message.id).execute(),
    db
      .selectFrom('sync.room_preference')
      .select(['user_id', 'notification_level', 'muted_until'])
      .where('room_id', '=', message.room_id)
      .where('user_id', 'in', candidateIds)
      .execute(),
    db
      .selectFrom('sync.user_preference')
      .select(['user_id', 'default_notification_level', 'quiet_hours_start', 'quiet_hours_end'])
      .where('user_id', 'in', candidateIds)
      .execute(),
    db
      .selectFrom('sync.hidden_person')
      .select('user_id')
      .where('hidden_user_id', '=', message.author_user_id)
      .where('user_id', 'in', candidateIds)
      .execute(),
    db
      .selectFrom('sync.read_cursor')
      .select('user_id')
      .where('room_id', '=', message.room_id)
      .where('thread_id', 'is', null)
      .where('read_seq', '>=', message.seq)
      .where('user_id', 'in', candidateIds)
      .execute(),
    db
      .selectFrom('app.device')
      .innerJoin('app.session', 'app.session.id', 'app.device.session_id')
      .select(['app.device.user_id', 'app.device.platform', 'app.device.push_token', 'app.device.time_zone'])
      .where('app.device.user_id', 'in', candidateIds)
      .where('app.device.notifications_allowed', '=', true)
      .where('app.device.push_token', 'is not', null)
      .where('app.session.revoked_at', 'is', null)
      .execute(),
  ])

  const everyone = mentions.find((mention) => mention.user_id === null)
  const important = everyone?.important ?? false
  const mentionedIds = new Set(mentions.flatMap((mention) => (mention.user_id ? [mention.user_id] : [])))
  const roomPreferenceByUser = new Map(roomPreferences.map((row) => [row.user_id, row]))
  const userPreferenceByUser = new Map(userPreferences.map((row) => [row.user_id, row]))
  const skippedIds = new Set([...hiders, ...cursors].map((row) => row.user_id))

  return devices.flatMap((device) => {
    if (!device.push_token || skippedIds.has(device.user_id)) return []
    const roomPreference = roomPreferenceByUser.get(device.user_id)
    const userPreference = userPreferenceByUser.get(device.user_id)
    const level =
      roomPreference?.notification_level ?? userPreference?.default_notification_level ?? NotificationLevel.all
    const mentioned = Boolean(everyone) || mentionedIds.has(device.user_id)

    if (level === NotificationLevel.none) return []
    if (level === NotificationLevel.mentions && !mentioned) return []
    if (!important) {
      if (roomPreference?.muted_until && roomPreference.muted_until > now) return []
      const { quiet_hours_start: start, quiet_hours_end: end } = userPreference ?? {}
      if (start && end && isInQuietHours({ start, end, timeZone: device.time_zone }, now)) return []
    }

    return [{ userId: device.user_id, platform: device.platform, token: device.push_token, important }]
  })
}

export default findPushRecipients
