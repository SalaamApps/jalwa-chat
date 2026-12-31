import { NotificationLevel } from '@jalwa/shared/preferences'
import { RoomKind } from '@jalwa/shared/rooms'
import type { Kysely } from 'kysely'

import type { Database, Message } from '../../database/types.ts'

/**
 * Works out who a new message, or a reminder of it, pushes to. Only people who have joined the room and can read the message are
 * asked, and in a support conversation the workspace's admins with its pushes on, and any admin it mentions by name, too: for a private reply in a task's thread, the person it is about, their main account, the task's sender and
 * the room's reviewers; otherwise whoever reads the room in full or reads the message's history period. From them it
 * leaves out the author, anyone who has already read it, anyone who hid the author, and anyone whose notification
 * level is none, or mentions without being mentioned. A muted room holds a push back unless the message is @important.
 * Quiet hours are left to findPushDevices, per device.
 *
 * An event's reminder keeps the author and those who read the message already. One for everyone counts as mentioning
 * everyone and passes a mute, as @important does.
 */
const findPushRecipients = async (
  db: Kysely<Database>,
  message: Message,
  { now = new Date(), eventReminder }: { now?: Date; eventReminder?: { isForEveryone: boolean } } = {},
): Promise<{ userIds: string[]; important: boolean }> => {
  const leftOutId = eventReminder ? null : message.author_user_id
  const [room, mentions] = await Promise.all([
    db.selectFrom('app.room').select('kind').where('id', '=', message.room_id).executeTakeFirstOrThrow(),
    db.selectFrom('app.mention').select(['user_id', 'important']).where('message_id', '=', message.id).execute(),
  ])
  const mentionedIds = new Set(mentions.flatMap((mention) => (mention.user_id ? [mention.user_id] : [])))
  const joined = await db
    .selectFrom('sync.room_member')
    .select(['user_id', 'runs_workspace'])
    .where('room_id', '=', message.room_id)
    .where('left_at', 'is', null)
    .$if(leftOutId !== null, (query) => query.where('user_id', '!=', leftOutId ?? ''))
    .execute()
  const admins =
    room.kind === RoomKind.support ? await findSupportAdmins(db, message.workspace_id, { leftOutId, mentionedIds }) : []
  const members = [
    ...joined,
    ...admins
      .filter((admin) => !joined.some((member) => member.user_id === admin.user_id))
      .map((admin) => ({ user_id: admin.user_id, runs_workspace: true })),
  ]
  if (members.length === 0) return { userIds: [], important: false }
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
  if (candidateIds.length === 0) return { userIds: [], important: false }

  const [roomPreferences, userPreferences, hiders, cursors] = await Promise.all([
    db
      .selectFrom('sync.room_preference')
      .select(['user_id', 'notification_level', 'muted_until'])
      .where('room_id', '=', message.room_id)
      .where('user_id', 'in', candidateIds)
      .execute(),
    db
      .selectFrom('sync.user_preference')
      .select(['user_id', 'default_notification_level'])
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
  ])

  const isForEveryone = eventReminder?.isForEveryone ?? false
  const everyone = mentions.find((mention) => mention.user_id === null)
  const important = eventReminder ? isForEveryone : (everyone?.important ?? false)
  const roomPreferenceByUser = new Map(roomPreferences.map((row) => [row.user_id, row]))
  const levelByUser = new Map(userPreferences.map((row) => [row.user_id, row.default_notification_level]))
  const skippedIds = new Set([...hiders, ...(eventReminder ? [] : cursors)].map((row) => row.user_id))

  const userIds = candidateIds.filter((userId) => {
    if (skippedIds.has(userId)) return false
    const roomPreference = roomPreferenceByUser.get(userId)
    const level = roomPreference?.notification_level ?? levelByUser.get(userId) ?? NotificationLevel.all
    const mentioned = isForEveryone || Boolean(everyone) || mentionedIds.has(userId)

    if (level === NotificationLevel.none) return false
    if (level === NotificationLevel.mentions && !mentioned) return false
    return important || !roomPreference?.muted_until || roomPreference.muted_until <= now
  })

  return { userIds, important }
}

export default findPushRecipients

// A support conversation reaches the workspace's admins, who answer it from their inbox without joining: those who
// have its pushes on, or all of them if none of those is left, as after the only one stepped down. One it mentions by
// name hears of it whatever they chose, as @all doesn't count
const findSupportAdmins = async (
  db: Kysely<Database>,
  workspaceId: string,
  { leftOutId, mentionedIds }: { leftOutId: string | null; mentionedIds: ReadonlySet<string> },
) => {
  const admins = await db
    .selectFrom('sync.admin_workspace')
    .leftJoin('app.support_push_off', (join) =>
      join
        .onRef('app.support_push_off.workspace_id', '=', 'sync.admin_workspace.workspace_id')
        .onRef('app.support_push_off.user_id', '=', 'sync.admin_workspace.user_id'),
    )
    .select(['sync.admin_workspace.user_id', 'app.support_push_off.user_id as off_user_id'])
    .where('sync.admin_workspace.workspace_id', '=', workspaceId)
    .execute()
  const on = admins.filter((admin) => admin.off_user_id === null || mentionedIds.has(admin.user_id))

  // The author is left out after choosing, so an admin answering doesn't count as someone told
  return (on.some((admin) => admin.off_user_id === null) ? on : admins).filter((admin) => admin.user_id !== leftOutId)
}
