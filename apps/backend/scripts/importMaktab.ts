// One-off: copies every organisation from Maktab Chat into Jalwa, with their files, then projects them with the repair.
// Rolls back unless --save is passed. --repair-only projects an import whose repair did not finish. Run from
// apps/backend with Jalwa's usual environment plus Maktab's:
//   MAKTAB_DATABASE_URL=postgres://… MAKTAB_S3_ENDPOINT=https://…/bucket MAKTAB_S3_ACCESS_KEY_ID=… \
//   MAKTAB_S3_SECRET_ACCESS_KEY=… [MAKTAB_S3_REGION=auto] npx tsx --env-file-if-exists=.env scripts/importMaktab.ts [--save]
// MAKTAB_S3_ENDPOINT is Maktab's S3_ENDPOINT as it is, with the bucket as its path.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { parseArgs } from 'node:util'

import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import makeReadCursorId from '@jalwa/shared/ids/makeReadCursorId'
import { LabelAppliesTo, LabelAudience, LabelSelection } from '@jalwa/shared/labels'
import { AttachmentKind, MessageRevisionReason, RoomEventType } from '@jalwa/shared/messages'
import { DigestFrequency, NotificationLevel } from '@jalwa/shared/preferences'
import {
  BUILT_IN_ROLE_ACTIONS,
  BUILT_IN_ROLE_DEFAULTS,
  OWNER_WORKSPACE_ACTIONS,
} from '@jalwa/shared/permissions/roleActions'
import { BuiltInRole, MemberStatus, OrganisationRole, RoomRole, WorkspaceRole } from '@jalwa/shared/roles'
import { RoomAudience, RoomKind, RoomMemberSource, RoomPostPermission } from '@jalwa/shared/rooms'
import { TodoReviewVerdict } from '@jalwa/shared/todos'
import { type Insertable, sql, type Transaction } from 'kysely'
import pg from 'pg'

import config from '../src/config.ts'
import createDatabase from '../src/database/createDatabase.ts'
import type { Database } from '../src/database/types.ts'
import getStorageKey from '../src/domains/files/getStorageKey.ts'
import getWeek from '../src/domains/messages/getWeek.ts'
import projectRoomReceipts from '../src/domains/reading/projectRoomReceipts.ts'
import repairOrganisation from '../src/domains/repair/repairOrganisation.ts'
import enqueue from '../src/jobs/enqueue.ts'
import { enqueuePollVoteReminder } from '../src/jobs/kinds/remindPollVoteJob.ts'
import { enqueueSavedReminder } from '../src/jobs/kinds/remindSavedMessageJob.ts'
import { enqueueTodoDueReminder } from '../src/jobs/kinds/remindTodoDueJob.ts'
import sendScheduledMessageJob from '../src/jobs/kinds/sendScheduledMessageJob.ts'

const { values: args } = parseArgs({
  options: { save: { type: 'boolean', default: false }, 'repair-only': { type: 'boolean', default: false } },
})
const env = (name: string) => {
  const value = process.env[name]
  if (!value) throw new Error(`Set ${name}`)
  return value
}
const must = <Value>(value: Value | null | undefined, what: string): Value => {
  if (value === null || value === undefined) throw new Error(`Missing ${what}`)
  return value
}

// Maktab's timestamps have no time zone and hold UTC. Jalwa's are all timestamptz, which this leaves alone.
pg.types.setTypeParser(pg.types.builtins.TIMESTAMP, (value) => new Date(`${value.replace(' ', 'T')}Z`))
const maktab = new pg.Pool({ connectionString: env('MAKTAB_DATABASE_URL') })
// shortcut: reads all of Maktab into memory, fine for its few schools; page through tables if it grows past ~1M messages
const load = async <Row>(query: string) => (await maktab.query(query)).rows as Row[]

const db = createDatabase(config.DATABASE_URL)

// Builds every projected row of the organisations, and the read receipts the repair leaves to a job
const project = async (organisationIds: string[]) => {
  for (const organisationId of organisationIds) {
    console.log(`[IMPORT] Projected ${organisationId}: ${await repairOrganisation(db, organisationId)} rows`)
  }
  const rooms = await db.selectFrom('app.room').select('id').where('organisation_id', 'in', organisationIds).execute()
  for (const room of rooms) {
    await db.transaction().execute((trx) => projectRoomReceipts(trx, { roomId: room.id }))
  }
}

if (args['repair-only']) {
  const organisations = await load<{ id: string }>(`SELECT id FROM organisation WHERE deleted_at IS NULL`)
  await project(organisations.map((organisation) => organisation.id))
  await Promise.all([db.destroy(), maktab.end()])
  process.exit(0)
}

const maktabEndpoint = new URL(env('MAKTAB_S3_ENDPOINT'))
const sourceBucket = maktabEndpoint.pathname.split('/')[1] ?? ''
const source = new S3Client({
  endpoint: maktabEndpoint.origin,
  region: process.env.MAKTAB_S3_REGION ?? 'auto',
  forcePathStyle: true,
  credentials: { accessKeyId: env('MAKTAB_S3_ACCESS_KEY_ID'), secretAccessKey: env('MAKTAB_S3_SECRET_ACCESS_KEY') },
})
const target = new S3Client({
  endpoint: config.S3_ENDPOINT,
  region: config.S3_REGION,
  forcePathStyle: config.S3_FORCE_PATH_STYLE,
  credentials: { accessKeyId: config.S3_ACCESS_KEY_ID, secretAccessKey: config.S3_SECRET_ACCESS_KEY },
})

// Copies one file unless Jalwa has it already, and answers its size, or null when Maktab no longer has it
const copyFile = async (fromKey: string, toKey: string, contentType: string): Promise<number | null> => {
  try {
    const head = await target.send(new HeadObjectCommand({ Bucket: config.S3_BUCKET, Key: toKey }))
    return head.ContentLength ?? 0
  } catch (error) {
    if ((error as { name?: string }).name !== 'NotFound') throw error
  }
  try {
    const object = await source.send(new GetObjectCommand({ Bucket: sourceBucket, Key: fromKey }))
    const body = await must(object.Body, fromKey).transformToByteArray()
    await target.send(
      new PutObjectCommand({ Bucket: config.S3_BUCKET, Key: toKey, Body: body, ContentType: contentType }),
    )
    return body.length
  } catch (error) {
    if ((error as { name?: string }).name === 'NoSuchKey') return null
    throw error
  }
}

const HOUR_MS = 60 * 60 * 1000
class DryRun extends Error {}
const now = new Date()
const MEMBERSHIP_KINDS: Record<string, RoomEventType> = {
  joined: RoomEventType.memberJoined,
  added: RoomEventType.memberJoined,
  left: RoomEventType.memberLeft,
  removed: RoomEventType.memberLeft,
}
const REVISION_REASONS: Record<string, MessageRevisionReason> = {
  edited: MessageRevisionReason.edited,
  deleted: MessageRevisionReason.deleted,
  expired: MessageRevisionReason.expired,
}
// Maktab's "Important only" lets @important through, which Jalwa's mentions level does and its none level doesn't
const NOTIFICATION_LEVELS: Record<string, NotificationLevel> = {
  mentions: NotificationLevel.mentions,
  important: NotificationLevel.mentions,
}
const ATTACHMENT_KINDS: Record<string, AttachmentKind> = {
  image: AttachmentKind.image,
  video: AttachmentKind.video,
  audio: AttachmentKind.audio,
}

// Maktab writes mentions as @[Name](id) and @all, Jalwa as <@id> and <!all>. Code is left as it is.
const CODE = /(```[\s\S]+?```|`[^`\n]+`)/
const toJalwaText = (text: string, userId: (id: string) => string) =>
  text
    .split(CODE)
    .map((part, index) =>
      index % 2
        ? part
        : part
            .replace(/@\[[^\]\n]*\]\(([0-9a-f-]{36})\)/gi, (_, id: string) => `<@${userId(id.toLowerCase())}>`)
            .replace(/(?<![\p{L}\p{N}_@])@(all|important)(?![\p{L}\p{N}_])/gu, '<!$1>')
            // Escapes older Maktab messages carry, which Jalwa has no use for
            .replace(/\\([!-/:-@[-`{-~])/g, '$1')
            .replace(/&#(\d+);/g, (_, codePoint: string) => String.fromCodePoint(Number(codePoint))),
    )
    .join('')
assert.equal(
  toJalwaText(
    'Hi @[Jo](0198a000-0000-7000-8000-000000000001) @all `@all` a\\*b&#33; @allison',
    (id) => `x${id.at(-1)}`,
  ),
  'Hi <@x1> <!all> `@all` a*b! @allison',
)

const insertAll = async <Table extends keyof Database>(
  trx: Transaction<Database>,
  table: Table,
  rows: Insertable<Database[Table]>[],
) => {
  for (let index = 0; index < rows.length; index += 1000) {
    await trx
      .insertInto(table)
      .values(rows.slice(index, index + 1000))
      .execute()
  }
  console.log(`[IMPORT] ${table}: ${rows.length}`)
}

const json = (value: string | null): unknown => {
  try {
    return value ? JSON.parse(value) : null
  } catch {
    return null
  }
}
const toTime = (minute: number | null) =>
  minute === null ? null : `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`

type Id = string
type MaktabUser = {
  id: Id
  name: string
  email: string | null
  preferred_name: string | null
  title: string | null
  username: string | null
  password_hash: string | null
  managed_organisation_id: Id | null
  digest_email: string | null
  email_notifications_enabled: boolean
  created_at: Date
  updated_at: Date
  deleted_at: Date | null
}
type MaktabMessage = {
  id: Id
  workspace_id: Id
  room_id: Id
  user_id: Id
  content: string
  attachments: string | null
  created_at: Date
  device_created_at: Date
  deleted_at: Date | null
  deleted_by: Id | null
  reply_to_message_id: Id | null
  pinned_at: Date | null
  pinned_by: Id | null
  kind: string | null
  poll: string | null
  poll_closed_at: Date | null
  poll_closed_by: Id | null
  expires_at: Date | null
  todo: string | null
  todo_due_at: Date | null
  todo_closed_at: Date | null
  todo_closed_by: Id | null
  thread_id: Id | null
  thread_user_id: Id | null
}
type MaktabAttachment = { id: Id; name: string; type: string; size: number; thumb?: string }

const [
  users,
  organisations,
  owners,
  workspaces,
  members,
  rooms,
  folders,
  groups,
  groupMembers,
  roomGroups,
  sources,
  roomMembers,
  messages,
  reactions,
  votes,
  responses,
  reviews,
  readStates,
  threadReadStates,
  supportReadStates,
  saved,
  scheduled,
  invites,
  inviteRooms,
  inviteGroups,
  revisions,
  auditEvents,
  firstSignIns,
] = await Promise.all([
  load<MaktabUser>(`SELECT * FROM "user"`),
  load<{ id: Id; name: string; code: string; created_at: Date }>(
    `SELECT id, name, code, created_at FROM organisation WHERE deleted_at IS NULL`,
  ),
  load<{ organisation_id: Id; user_id: Id }>(`SELECT * FROM organisation_owner WHERE deleted_at IS NULL`),
  load<{
    id: Id
    organisation_id: Id
    name: string
    time_zone: string | null
    quiet_start_minute: number | null
    quiet_end_minute: number | null
    archive_retention_hours: number
    created_at: Date
  }>(`SELECT * FROM workspace WHERE deleted_at IS NULL`),
  load<{
    id: Id
    workspace_id: Id
    user_id: Id
    role: WorkspaceRole
    tags: string | null
    expires_at: Date | null
    linked_to_user_id: Id | null
    created_at: Date
  }>(`SELECT * FROM member WHERE deleted_at IS NULL`),
  load<{
    id: Id
    workspace_id: Id
    name: string
    kind: string
    folder_id: Id | null
    post_permission: RoomPostPermission
    audience: string
    auto_delete_hours: number | null
    delete_at: Date | null
    created_by: Id
    created_at: Date
  }>(`SELECT * FROM room WHERE deleted_at IS NULL`),
  load<{ id: Id; workspace_id: Id; name: string; parent_id: Id | null; color: string | null }>(
    `SELECT * FROM room_folder WHERE deleted_at IS NULL ORDER BY name`,
  ),
  load<{ id: Id; workspace_id: Id; name: string; color: string | null }>(
    `SELECT * FROM user_group WHERE deleted_at IS NULL ORDER BY name`,
  ),
  load<{ group_id: Id; user_id: Id }>(`SELECT * FROM user_group_member WHERE deleted_at IS NULL`),
  load<{ id: Id; room_id: Id; group_id: Id; created_by: Id; created_at: Date }>(
    `SELECT * FROM room_group WHERE deleted_at IS NULL`,
  ),
  load<{ room_id: Id; user_id: Id; kind: string; room_group_id: Id | null; created_at: Date }>(
    `SELECT * FROM room_member_source`,
  ),
  load<{
    id: Id
    room_id: Id
    user_id: Id
    role: string
    joined_at: Date | null
    created_at: Date
    deleted_at: Date | null
  }>(`SELECT * FROM room_member`),
  load<MaktabMessage>(`SELECT * FROM message ORDER BY created_at, id`),
  load<{ message_id: Id; user_id: Id; emoji: string; updated_at: Date }>(
    `SELECT * FROM message_reaction WHERE deleted_at IS NULL`,
  ),
  load<{ message_id: Id; user_id: Id; option_ids: string; updated_at: Date }>(
    `SELECT * FROM poll_vote WHERE deleted_at IS NULL`,
  ),
  load<{ message_id: Id; user_id: Id; updated_at: Date }>(`SELECT * FROM todo_response WHERE deleted_at IS NULL`),
  load<{ message_id: Id; user_id: Id; reviewer_id: Id; verdict: string; created_at: Date }>(
    `SELECT * FROM todo_review WHERE deleted_at IS NULL`,
  ),
  load<{ room_id: Id; user_id: Id; last_read_message_id: Id | null; notifications: string }>(
    `SELECT * FROM room_read_state`,
  ),
  load<{ room_id: Id; thread_id: Id; user_id: Id; thread_user_id: Id | null; last_read_message_id: Id | null }>(
    `SELECT * FROM thread_read_state`,
  ),
  load<{ workspace_id: Id; person_id: Id; user_id: Id; last_read_message_id: Id | null }>(
    `SELECT * FROM support_read_state`,
  ),
  load<{ message_id: Id; user_id: Id; remind_at: Date | null; reminded_at: Date | null; created_at: Date }>(
    `SELECT * FROM saved_message WHERE deleted_at IS NULL`,
  ),
  load<{
    id: Id
    room_id: Id
    user_id: Id
    content: string
    attachments: string | null
    reply_to_message_id: Id | null
    scheduled_for: Date
    created_at: Date
  }>(`SELECT * FROM scheduled_message WHERE deleted_at IS NULL AND sent_at IS NULL`),
  load<{
    id: Id
    workspace_id: Id
    email: string
    role: WorkspaceRole
    expires_at: Date | null
    created_by: Id
    created_at: Date
  }>(`SELECT * FROM invite WHERE deleted_at IS NULL AND accepted_at IS NULL`),
  load<{ invite_id: Id; room_id: Id }>(`SELECT * FROM invite_room WHERE deleted_at IS NULL`),
  load<{ invite_id: Id; group_id: Id }>(`SELECT * FROM invite_group WHERE deleted_at IS NULL`),
  load<{
    message_id: Id
    workspace_id: Id
    room_id: Id
    author_id: Id
    kind: string
    content: string
    attachments: MaktabAttachment[] | null
    changed_by: Id | null
    archived_at: Date
  }>(`SELECT * FROM internal.message_revision ORDER BY archived_at`),
  load<{
    id: Id
    created_at: Date
    organisation_id: Id | null
    workspace_id: Id | null
    actor_id: Id | null
    kind: string
    room_id: Id | null
    message_id: Id | null
    target_user_id: Id | null
    details: Record<string, unknown> | null
  }>(`SELECT * FROM internal.audit_event ORDER BY id`),
  // Expired sessions are deleted, so a device or a message they wrote shows they signed in too
  load<{ user_id: Id; at: Date }>(
    `SELECT user_id, min(created_at) AS at FROM (
      SELECT user_id, created_at FROM session
      UNION ALL SELECT user_id, created_at FROM device
      UNION ALL SELECT user_id, created_at FROM message WHERE kind IS NULL
    ) sign_ins GROUP BY user_id`,
  ),
])

// People. Anyone with a Jalwa account under the same email keeps it. Only people the import names are brought in.
const emailOf = (user: MaktabUser) => (user.deleted_at ? null : (user.email?.toLowerCase() ?? null))
const emails = users.flatMap((user) => emailOf(user) ?? [])
const existingUsers =
  emails.length > 0
    ? await db
        .selectFrom('app.user')
        .select(['id', 'email', 'first_signed_in_at'])
        .where('email', 'in', emails)
        .execute()
    : []
const jalwaIdByEmail = new Map(existingUsers.map((user) => [user.email, user.id]))
const userIds = new Map(users.map((user) => [user.id, jalwaIdByEmail.get(emailOf(user)) ?? user.id]))
const namedUserIds = new Set<Id>()
const u = (id: Id) => {
  namedUserIds.add(id)
  return userIds.get(id) ?? id
}
const usersById = new Map(users.map((user) => [user.id, user]))
const firstSignInOf = new Map(firstSignIns.map((row) => [row.user_id, row.at]))
const signedInUserIds = new Set([
  ...firstSignIns.map((row) => userIds.get(row.user_id) ?? row.user_id),
  ...existingUsers.flatMap((user) => (user.first_signed_in_at ? [user.id] : [])),
])

const handleOf = (code: string) => code.replace(/-+$/, '')
const organisationIds = new Set(organisations.map((organisation) => organisation.id))
const taken = await db
  .selectFrom('app.organisation')
  .select(['id', 'handle'])
  .where((eb) =>
    eb.or([
      eb('id', 'in', [...organisationIds]),
      eb(
        'handle',
        'in',
        organisations.map((organisation) => handleOf(organisation.code)),
      ),
    ]),
  )
  .execute()
if (taken.length > 0) throw new Error(`Already in Jalwa: ${taken.map((row) => row.handle).join(', ')}`)

const liveWorkspaces = workspaces.filter((workspace) => organisationIds.has(workspace.organisation_id))
const workspacesById = new Map(liveWorkspaces.map((workspace) => [workspace.id, workspace]))
const organisationOf = (workspaceId: Id) =>
  must(workspacesById.get(workspaceId), `workspace ${workspaceId}`).organisation_id
const liveMembers = members.filter(
  (member) => workspacesById.has(member.workspace_id) && !usersById.get(member.user_id)?.deleted_at,
)
const memberOf = new Map(liveMembers.map((member) => [`${member.workspace_id}:${member.user_id}`, member]))
const ownersByOrganisation = Map.groupBy(owners, (owner) => owner.organisation_id)
const isOwner = (organisationId: Id, userId: Id) =>
  ownersByOrganisation.get(organisationId)?.some((owner) => owner.user_id === userId) ?? false

const liveRooms = rooms.filter((room) => workspacesById.has(room.workspace_id))
const regularRooms = liveRooms.filter((room) => room.kind === 'room')
const regularRoomIds = new Set(regularRooms.map((room) => room.id))
const supportRoomIds = new Set(liveRooms.filter((room) => room.kind === 'support').map((room) => room.id))
const messagesById = new Map(messages.map((message) => [message.id, message]))
const messageOf = (id: Id) => must(messagesById.get(id), `message ${id}`)

// Each person's conversation in Maktab's one support room becomes a Jalwa support room of its own. The admins' copy
// of a send to many is left out, as each person has their own copy.
const supportRooms = new Map<string, { id: Id; workspaceId: Id; userId: Id; createdAt: Date }>()
const jalwaRoomOf = (message: MaktabMessage): Id | null => {
  if (regularRoomIds.has(message.room_id)) return message.room_id
  if (!supportRoomIds.has(message.room_id) || !message.thread_user_id || message.kind) return null
  const key = `${message.workspace_id}:${message.thread_user_id}`
  const room = supportRooms.get(key) ?? {
    id: randomUUID(),
    workspaceId: message.workspace_id,
    userId: message.thread_user_id,
    createdAt: message.created_at,
  }
  supportRooms.set(key, room)
  return room.id
}
const roomOfMessage = new Map<Id, Id>()
for (const message of messages) {
  if (message.kind && !MEMBERSHIP_KINDS[message.kind]) continue
  const roomId = jalwaRoomOf(message)
  if (roomId) roomOfMessage.set(message.id, roomId)
}
const roomIdOf = (messageId: Id) => must(roomOfMessage.get(messageId), `room of ${messageId}`)

// Each room's messages and joined/left lines share one sequence, in the order they were written
const seqOf = new Map<Id, number>()
const lastSeq = new Map<Id, number>()
for (const message of messages) {
  const roomId = roomOfMessage.get(message.id)
  if (!roomId) continue
  const seq = (lastSeq.get(roomId) ?? 0) + 1
  lastSeq.set(roomId, seq)
  seqOf.set(message.id, seq)
}

const editedAt = new Map(
  revisions
    .filter((revision) => revision.kind === 'edited')
    .map((revision) => [revision.message_id, revision.archived_at]),
)
const groupMembersByGroup = Map.groupBy(groupMembers, (row) => row.group_id)
const roomGroupsById = new Map(roomGroups.map((row) => [row.id, row]))

const organisationRows: Insertable<Database['app.organisation']>[] = []
const roleRows: (Insertable<Database['app.role']> & { id: string })[] = []
const organisationMemberRows = new Map<string, Insertable<Database['sync.organisation_member']>>()
const workspaceRows: Insertable<Database['app.workspace']>[] = []
const workspaceMemberRows: Insertable<Database['sync.workspace_member']>[] = []
const labelGroupRows: Insertable<Database['sync.label_group']>[] = []
const labelRows: Insertable<Database['sync.label']>[] = []
const personLabelRows = new Map<string, Insertable<Database['app.person_label']>>()
const peopleByWorkspace = new Map<Id, Set<Id>>()

for (const organisation of organisations) {
  const hours = liveWorkspaces
    .filter((workspace) => workspace.organisation_id === organisation.id)
    .map((workspace) => workspace.archive_retention_hours)
  organisationRows.push({
    id: organisation.id,
    name: organisation.name,
    handle: handleOf(organisation.code),
    archive_retention_days: Math.max(30, Math.min(3650, Math.ceil(Math.max(0, ...hours) / 24))),
    created_at: organisation.created_at,
  })
  for (const builtIn of Object.values(BuiltInRole)) {
    roleRows.push({
      id: randomUUID(),
      organisation_id: organisation.id,
      built_in: builtIn,
      name: BUILT_IN_ROLE_DEFAULTS[builtIn].name,
      actions: [...BUILT_IN_ROLE_ACTIONS[builtIn]],
      reach: BUILT_IN_ROLE_DEFAULTS[builtIn].reach,
    })
  }
}
const roleIdOf = (organisationId: string, builtIn: BuiltInRole) =>
  must(
    roleRows.find((role) => role.organisation_id === organisationId && role.built_in === builtIn),
    `role ${builtIn} of ${organisationId}`,
  ).id

for (const workspace of liveWorkspaces) {
  const base = { organisation_id: workspace.organisation_id, workspace_id: workspace.id }
  const workspaceFolders = folders.filter((folder) => folder.workspace_id === workspace.id)
  const foldersById = new Map(workspaceFolders.map((folder) => [folder.id, folder]))
  const pathOf = (folder: (typeof folders)[number]): string => {
    const parent = folder.parent_id ? foldersById.get(folder.parent_id) : undefined
    return parent ? `${pathOf(parent)} / ${folder.name}` : folder.name
  }

  // Folders become one group of labels for rooms, which the room list is grouped by
  let grouping = '[]'
  if (workspaceFolders.length > 0) {
    const groupId = randomUUID()
    grouping = JSON.stringify([groupId])
    labelGroupRows.push({
      id: groupId,
      ...base,
      applies_to: LabelAppliesTo.rooms,
      name: 'Folders',
      selection: LabelSelection.one,
    })
    workspaceFolders
      .map((folder) => ({ folder, name: pathOf(folder) }))
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach(({ folder, name }, position) =>
        labelRows.push({
          id: folder.id,
          ...base,
          group_id: groupId,
          applies_to: LabelAppliesTo.rooms,
          name,
          color: folder.color,
          audience: LabelAudience.everyone,
          position,
        }),
      )
  }

  // Groups of people and members' tags both become labels for people, shown beside their names
  const workspaceGroups = groups.filter((group) => group.workspace_id === workspace.id)
  if (workspaceGroups.length > 0) {
    const groupId = randomUUID()
    labelGroupRows.push({
      id: groupId,
      ...base,
      applies_to: LabelAppliesTo.people,
      name: 'Groups',
      selection: LabelSelection.many,
    })
    workspaceGroups.forEach((group, position) => {
      labelRows.push({
        id: group.id,
        ...base,
        group_id: groupId,
        applies_to: LabelAppliesTo.people,
        name: group.name,
        color: group.color,
        audience: LabelAudience.everyone,
        position,
      })
      for (const member of groupMembersByGroup.get(group.id) ?? []) {
        if (!memberOf.has(`${workspace.id}:${member.user_id}`)) continue
        personLabelRows.set(`${group.id}:${member.user_id}`, {
          organisation_id: workspace.organisation_id,
          user_id: u(member.user_id),
          label_id: group.id,
        })
      }
    })
  }

  const workspaceMembers = liveMembers.filter((member) => member.workspace_id === workspace.id)
  const tagLabelIds = new Map<string, Id>()
  const tagGroupId = randomUUID()
  for (const member of workspaceMembers) {
    for (const tag of (json(member.tags) as string[] | null) ?? []) {
      const key = tag.trim().toLowerCase()
      if (!tagLabelIds.has(key)) {
        tagLabelIds.set(key, randomUUID())
        labelRows.push({
          id: tagLabelIds.get(key),
          ...base,
          group_id: tagGroupId,
          applies_to: LabelAppliesTo.people,
          name: tag.trim(),
          audience: LabelAudience.everyone,
          position: tagLabelIds.size,
        })
      }
      const labelId = must(tagLabelIds.get(key), `tag ${key}`)
      personLabelRows.set(`${labelId}:${member.user_id}`, {
        organisation_id: workspace.organisation_id,
        user_id: u(member.user_id),
        label_id: labelId,
      })
    }
  }
  if (tagLabelIds.size > 0) {
    labelGroupRows.push({
      id: tagGroupId,
      ...base,
      applies_to: LabelAppliesTo.people,
      name: 'Tags',
      selection: LabelSelection.many,
    })
  }

  workspaceRows.push({
    id: workspace.id,
    organisation_id: workspace.organisation_id,
    name: workspace.name,
    time_zone: workspace.time_zone ?? 'UTC',
    default_grouping: grouping,
    quiet_hours_start: toTime(workspace.quiet_start_minute),
    quiet_hours_end: toTime(workspace.quiet_end_minute),
    created_at: workspace.created_at,
  })

  // Owners are admins of every workspace, through rows flagged as being there by ownership
  const ownerIds = new Set(
    (ownersByOrganisation.get(workspace.organisation_id) ?? [])
      .map((owner) => owner.user_id)
      .filter((id) => !usersById.get(id)?.deleted_at),
  )
  const people = new Set([...workspaceMembers.map((member) => member.user_id), ...ownerIds])
  peopleByWorkspace.set(workspace.id, people)
  for (const userId of people) {
    const member = memberOf.get(`${workspace.id}:${userId}`)
    const owner = ownerIds.has(userId)
    const role = owner ? WorkspaceRole.admin : must(member, `member ${userId}`).role
    workspaceMemberRows.push({
      id: member?.id,
      workspace_id: workspace.id,
      organisation_id: workspace.organisation_id,
      user_id: u(userId),
      role,
      role_id: roleIdOf(workspace.organisation_id, BuiltInRole[role]),
      role_actions: JSON.stringify(owner ? OWNER_WORKSPACE_ACTIONS : BUILT_IN_ROLE_ACTIONS[BuiltInRole[role]]),
      via_ownership: owner,
      linked_to_user_id: member?.linked_to_user_id ? u(member.linked_to_user_id) : null,
      default_grouping: grouping,
      expires_at: owner ? null : (member?.expires_at ?? null),
      created_at: member?.created_at,
    })
    const user = must(usersById.get(userId), `user ${userId}`)
    const managed = user.managed_organisation_id === workspace.organisation_id
    organisationMemberRows.set(`${workspace.organisation_id}:${userId}`, {
      organisation_id: workspace.organisation_id,
      user_id: u(userId),
      role: owner ? OrganisationRole.owner : OrganisationRole.member,
      managed,
      username: managed ? user.username?.trim().toLowerCase() : null,
      status: MemberStatus.active,
    })
  }
}

// A person may be in a room while they are in its workspace and their time as a guest has not run out
const canBeIn = (workspaceId: Id, userId: Id) => {
  if (usersById.get(userId)?.deleted_at) return false
  if (isOwner(organisationOf(workspaceId), userId)) return true
  const member = memberOf.get(`${workspaceId}:${userId}`)
  return Boolean(member && (!member.expires_at || member.expires_at > now))
}
const runsWorkspace = (workspaceId: Id, userId: Id) =>
  isOwner(organisationOf(workspaceId), userId) || memberOf.get(`${workspaceId}:${userId}`)?.role === WorkspaceRole.admin
const nameOf = (userId: Id) => {
  const user = usersById.get(userId)
  return { name: user?.preferred_name ?? user?.name ?? null, title: user?.title ?? null }
}

const labelIds = new Set(labelRows.map((label) => label.id))
const roomRows: Insertable<Database['app.room']>[] = []
const roomLabelRows: Insertable<Database['app.room_label']>[] = []
const roomPersonLabelRows: Insertable<Database['app.room_person_label']>[] = []
const sourceRows = new Map<string, Insertable<Database['app.room_member_source']>>()
const roomMemberRows: Insertable<Database['sync.room_member']>[] = []

// Each person's room member row in Maktab: the current one, or else the one they left most recently
type MaktabRoomMember = (typeof roomMembers)[number]
const latestRoomMember = new Map<string, MaktabRoomMember>()
const isLater = (row: MaktabRoomMember, than: MaktabRoomMember) =>
  !row.deleted_at || (than.deleted_at !== null && row.deleted_at > than.deleted_at)
for (const row of roomMembers) {
  const key = `${row.room_id}:${row.user_id}`
  const current = latestRoomMember.get(key)
  if (!current || isLater(row, current)) latestRoomMember.set(key, row)
}
const authorsByRoom = Map.groupBy(
  messages.filter((message) => roomOfMessage.has(message.id)),
  (message) => roomIdOf(message.id),
)

// Writes a room's member rows, so the repair finds everyone already in and adds no "joined" lines. Anyone else who
// wrote in it gets a row marked as left, so their messages keep a name.
const addRoomMembers = (
  roomId: Id,
  workspaceId: Id,
  memberRoles: Map<Id, RoomRole>,
  previous: (userId: Id) => MaktabRoomMember | undefined,
) => {
  for (const [userId, role] of memberRoles) {
    const earlier = previous(userId)
    roomMemberRows.push({
      id: earlier && !earlier.deleted_at ? earlier.id : undefined,
      room_id: roomId,
      workspace_id: workspaceId,
      user_id: u(userId),
      role,
      runs_workspace: runsWorkspace(workspaceId, userId),
      ...nameOf(userId),
      has_signed_in: signedInUserIds.has(u(userId)),
      joined_at: earlier?.joined_at ?? earlier?.created_at,
    })
  }
  const gone = new Set((authorsByRoom.get(roomId) ?? []).map((message) => message.user_id))
  for (const userId of gone) {
    if (memberRoles.has(userId)) continue
    const earlier = previous(userId)
    roomMemberRows.push({
      room_id: roomId,
      workspace_id: workspaceId,
      user_id: u(userId),
      role: RoomRole.member,
      ...nameOf(userId),
      has_signed_in: signedInUserIds.has(u(userId)),
      joined_at: earlier?.joined_at ?? earlier?.created_at,
      left_at: earlier?.deleted_at ?? now,
    })
  }
}

const addSource = (row: Insertable<Database['app.room_member_source']>) =>
  sourceRows.set(`${row.room_id}:${row.user_id}:${row.source}:${row.label_id ?? ''}`, row)
const SOURCE_KINDS: Record<string, RoomMemberSource> = {
  direct: RoomMemberSource.direct,
  group: RoomMemberSource.label,
  workspace: RoomMemberSource.workspace,
}

const sourcesByRoom = Map.groupBy(sources, (source) => source.room_id)
for (const room of regularRooms) {
  roomRows.push({
    id: room.id,
    organisation_id: organisationOf(room.workspace_id),
    workspace_id: room.workspace_id,
    kind: RoomKind.room,
    name: room.name,
    post_permission: room.post_permission,
    audience: room.audience === 'workspace' ? RoomAudience.workspace : RoomAudience.selected,
    auto_delete_hours: room.auto_delete_hours,
    delete_at: room.delete_at,
    last_seq: lastSeq.get(room.id) ?? 0,
    created_by_user_id: u(room.created_by),
    created_at: room.created_at,
  })
  if (room.folder_id && labelIds.has(room.folder_id)) roomLabelRows.push({ room_id: room.id, label_id: room.folder_id })

  const roleOf = (userId: Id) => {
    const row = latestRoomMember.get(`${room.id}:${userId}`)
    return row && !row.deleted_at && row.role === 'admin' ? RoomRole.admin : RoomRole.member
  }
  const memberRoles = new Map<Id, RoomRole>()
  for (const source of sourcesByRoom.get(room.id) ?? []) {
    if (!canBeIn(room.workspace_id, source.user_id)) continue
    memberRoles.set(source.user_id, roleOf(source.user_id))
    // Linked sources are worked out again by the repair
    const kind = SOURCE_KINDS[source.kind]
    const roomGroup = source.room_group_id ? roomGroupsById.get(source.room_group_id) : undefined
    if (!kind || (source.kind === 'group' && !roomGroup)) continue
    addSource({
      room_id: room.id,
      user_id: u(source.user_id),
      source: kind,
      role: roleOf(source.user_id),
      label_id: roomGroup?.group_id ?? null,
      created_at: source.created_at,
    })
  }
  // A room for the whole workspace has everyone in it, owners too
  if (room.audience === 'workspace') {
    for (const userId of peopleByWorkspace.get(room.workspace_id) ?? []) {
      if (!canBeIn(room.workspace_id, userId)) continue
      memberRoles.set(userId, roleOf(userId))
      addSource({ room_id: room.id, user_id: u(userId), source: RoomMemberSource.workspace, role: roleOf(userId) })
    }
  }
  addRoomMembers(room.id, room.workspace_id, memberRoles, (userId) => latestRoomMember.get(`${room.id}:${userId}`))
}
for (const roomGroup of roomGroups) {
  if (!regularRoomIds.has(roomGroup.room_id) || !labelIds.has(roomGroup.group_id)) continue
  roomPersonLabelRows.push({
    room_id: roomGroup.room_id,
    label_id: roomGroup.group_id,
    created_by_user_id: u(roomGroup.created_by),
    created_at: roomGroup.created_at,
  })
}

for (const room of supportRooms.values()) {
  roomRows.push({
    id: room.id,
    organisation_id: organisationOf(room.workspaceId),
    workspace_id: room.workspaceId,
    kind: RoomKind.support,
    support_user_id: u(room.userId),
    name: 'Admins',
    post_permission: RoomPostPermission.everyone,
    audience: RoomAudience.selected,
    allow_forwarding: false,
    last_seq: lastSeq.get(room.id) ?? 0,
    created_by_user_id: u(room.userId),
    created_at: room.createdAt,
  })
  addSource({ room_id: room.id, user_id: u(room.userId), source: RoomMemberSource.direct, role: RoomRole.member })
  // Admins who answered are in it as having posted, and a linked account's main account through the link
  const memberRoles = new Map<Id, RoomRole>()
  if (canBeIn(room.workspaceId, room.userId)) {
    memberRoles.set(room.userId, RoomRole.member)
    const mainId = memberOf.get(`${room.workspaceId}:${room.userId}`)?.linked_to_user_id
    if (mainId && canBeIn(room.workspaceId, mainId)) memberRoles.set(mainId, RoomRole.member)
  }
  for (const message of authorsByRoom.get(room.id) ?? []) {
    if (message.user_id === room.userId || !canBeIn(room.workspaceId, message.user_id)) continue
    if (!runsWorkspace(room.workspaceId, message.user_id)) continue
    memberRoles.set(message.user_id, RoomRole.member)
    addSource({ room_id: room.id, user_id: u(message.user_id), source: RoomMemberSource.posted, role: RoomRole.member })
  }
  addRoomMembers(room.id, room.workspaceId, memberRoles, () => undefined)
}

// Files, each copied once however many messages or archived versions have it
const fileRows = new Map<Id, Insertable<Database['app.stored_file']>>()
const missingFiles = new Set<Id>()
const storeFile = async (
  attachment: MaktabAttachment,
  where: { workspaceId: Id; roomId: Id; userId: Id; createdAt: Date },
): Promise<number | null> => {
  const stored = fileRows.get(attachment.id)
  if (stored) return stored.size_bytes
  if (missingFiles.has(attachment.id)) return null
  const organisationId = organisationOf(where.workspaceId)
  const storageKey = getStorageKey(organisationId, attachment.id)
  const contentType = attachment.type || 'application/octet-stream'
  const fromKey = `workspaces/${where.workspaceId}/rooms/${where.roomId}/${where.userId}/${attachment.id}`
  const size = args.save ? await copyFile(fromKey, storageKey, contentType) : attachment.size
  if (size === null) {
    missingFiles.add(attachment.id)
    return null
  }
  fileRows.set(attachment.id, {
    id: attachment.id,
    organisation_id: organisationId,
    uploaded_by_user_id: u(where.userId),
    storage_key: storageKey,
    content_type: contentType,
    size_bytes: size,
    created_at: where.createdAt,
  })
  return size
}

// Messages and everything on them
const messageRows: Insertable<Database['sync.message']>[] = []
const eventRows: Insertable<Database['sync.room_event']>[] = []
const attachmentRows: Insertable<Database['sync.attachment']>[] = []
const pollRows: Insertable<Database['sync.poll']>[] = []
const pinRows: Insertable<Database['sync.message_pin']>[] = []
const todoRows: Insertable<Database['sync.todo']>[] = []

const roomsById = new Map(roomRows.map((room) => [room.id, room]))
const placeOf = (messageId: Id) => ({
  room_id: roomIdOf(messageId),
  workspace_id: messageOf(messageId).workspace_id,
  week: getWeek(messageOf(messageId).created_at),
})
// Where a row on a message sits, with whose private task thread it is in, if any
const threadPlaceOf = (messageId: Id) => {
  const message = messageOf(messageId)
  const threadUserId = supportRoomIds.has(message.room_id) ? null : message.thread_user_id
  const root = message.thread_id ? messagesById.get(message.thread_id) : undefined
  return {
    ...placeOf(messageId),
    thread_user_id: threadUserId ? u(threadUserId) : null,
    todo_sender_id: threadUserId && root?.todo ? u(root.user_id) : null,
  }
}

for (const message of messages) {
  const roomId = roomOfMessage.get(message.id)
  if (!roomId) continue
  const seq = must(seqOf.get(message.id), `seq of ${message.id}`)

  const eventType = message.kind ? MEMBERSHIP_KINDS[message.kind] : undefined
  if (eventType) {
    eventRows.push({
      ...placeOf(message.id),
      seq,
      type: eventType,
      user_id: u(message.user_id),
      created_at: message.created_at,
    })
    continue
  }

  const deleted = message.deleted_at !== null
  const poll = deleted
    ? null
    : (json(message.poll) as { options: { id: string; text: string }[]; multiple: boolean } | null)
  const text = deleted ? '' : toJalwaText(message.content, u)
  const replyTo = message.reply_to_message_id
  const place = threadPlaceOf(message.id)
  messageRows.push({
    id: message.id,
    ...place,
    seq,
    author_user_id: u(message.user_id),
    content: poll ? '' : text,
    reply_to_message_id: replyTo && roomOfMessage.get(replyTo) === roomId ? replyTo : null,
    thread_id: message.thread_id,
    client_created_at: message.device_created_at,
    created_at: message.created_at,
    edited_at: deleted ? null : (editedAt.get(message.id) ?? null),
    deleted_at: message.deleted_at,
    deleted_by_user_id: message.deleted_at && message.deleted_by ? u(message.deleted_by) : null,
    expires_at: message.expires_at,
  })
  // A deleted message's files are kept with its archived versions, below
  if (deleted) continue

  const todo = json(message.todo) as {
    everyone: boolean
    user_ids: Id[]
    groups: { id: Id }[]
    done_by?: string
  } | null
  // Jalwa's tasks name people, so a group is the people in it now
  const chosen =
    todo && !todo.everyone
      ? [
          ...new Set(
            [
              ...todo.user_ids,
              ...todo.groups.flatMap((group) => (groupMembersByGroup.get(group.id) ?? []).map((row) => row.user_id)),
            ].map(u),
          ),
        ]
      : null

  if (poll) {
    const closed = message.poll_closed_at !== null && message.poll_closed_at <= now
    const base = {
      id: message.id,
      message_id: message.id,
      ...placeOf(message.id),
      question: text,
      options: JSON.stringify(poll.options),
      allows_multiple: poll.multiple,
      created_at: message.created_at,
    }
    // A poll that asks people to vote was a task too in Maktab: closed as one, and due rather than closing. One past
    // its due date stays open, as it was
    pollRows.push(
      todo
        ? {
            ...base,
            asks_votes: true,
            chosen_user_ids: chosen ? JSON.stringify(chosen) : null,
            closes_at: message.todo_due_at && message.todo_due_at > now ? message.todo_due_at : null,
            closed_at: message.todo_closed_at,
            closed_by_user_id: message.todo_closed_by ? u(message.todo_closed_by) : null,
          }
        : {
            ...base,
            closes_at: closed ? null : message.poll_closed_at,
            closed_at: closed ? message.poll_closed_at : null,
            closed_by_user_id: closed && message.poll_closed_by ? u(message.poll_closed_by) : null,
          },
    )
  }
  if (message.pinned_at) {
    pinRows.push({
      id: makeKeyedId('message_pin', message.id),
      message_id: message.id,
      ...placeOf(message.id),
      pinned_by_user_id: u(message.pinned_by ?? message.user_id),
      pinned_at: message.pinned_at,
    })
  }
  if (todo && !poll) {
    todoRows.push({
      id: message.id,
      message_id: message.id,
      ...placeOf(message.id),
      sender_user_id: u(message.user_id),
      chosen_user_ids: chosen ? JSON.stringify(chosen) : null,
      due_at: message.todo_due_at,
      needs_hand_in: todo.done_by === 'review',
      closed_at: message.todo_closed_at,
      closed_by_user_id: message.todo_closed_by ? u(message.todo_closed_by) : null,
      created_at: message.created_at,
    })
  }

  // A send to many gives each copy the same files, so a file may be on several messages
  const attachments = (json(message.attachments) as MaktabAttachment[] | null) ?? []
  for (const [position, attachment] of attachments.slice(0, 10).entries()) {
    const where = {
      workspaceId: message.workspace_id,
      roomId: message.room_id,
      userId: message.user_id,
      createdAt: message.created_at,
    }
    const size = await storeFile(attachment, where)
    if (size === null) continue
    const contentType = attachment.type || 'application/octet-stream'
    attachmentRows.push({
      id: randomUUID(),
      message_id: message.id,
      ...place,
      stored_file_id: attachment.id,
      position,
      kind: ATTACHMENT_KINDS[contentType.split('/')[0] ?? ''] ?? AttachmentKind.file,
      name: attachment.name,
      content_type: contentType,
      size_bytes: size,
      thumbhash: attachment.thumb ?? null,
      created_at: message.created_at,
    })
  }
}

const liveMessage = (id: Id) => roomOfMessage.has(id) && !messageOf(id).deleted_at && !messageOf(id).kind

const reactionRows = reactions
  .filter((reaction) => liveMessage(reaction.message_id))
  .map((reaction): Insertable<Database['sync.message_reaction']> => ({
    id: makeKeyedId('message_reaction', reaction.message_id, u(reaction.user_id)),
    message_id: reaction.message_id,
    ...threadPlaceOf(reaction.message_id),
    user_id: u(reaction.user_id),
    emoji: reaction.emoji,
    reacted_at: reaction.updated_at,
  }))
const pollIds = new Set(pollRows.map((poll) => poll.id))
const voteRows = votes
  .filter((vote) => pollIds.has(vote.message_id))
  .map((vote): Insertable<Database['sync.poll_vote']> => ({
    id: makeKeyedId('poll_vote', vote.message_id, u(vote.user_id)),
    poll_id: vote.message_id,
    ...placeOf(vote.message_id),
    user_id: u(vote.user_id),
    option_ids: JSON.stringify(json(vote.option_ids) ?? []),
    voted_at: vote.updated_at,
  }))
const todoIds = new Set(todoRows.map((todo) => todo.id))
const responseRows = responses
  .filter((response) => todoIds.has(response.message_id))
  .map((response): Insertable<Database['sync.todo_response']> => ({
    id: makeKeyedId('todo_response', response.message_id, u(response.user_id)),
    todo_id: response.message_id,
    ...placeOf(response.message_id),
    thread_user_id: u(response.user_id),
    todo_sender_id: u(messageOf(response.message_id).user_id),
    responded_by_user_id: u(response.user_id),
    submitted_at: response.updated_at,
  }))
const reviewRows = reviews
  .filter((review) => todoIds.has(review.message_id))
  .map((review): Insertable<Database['sync.todo_review']> => ({
    id: makeKeyedId('todo_review', review.message_id, u(review.user_id)),
    todo_id: review.message_id,
    ...placeOf(review.message_id),
    thread_user_id: u(review.user_id),
    todo_sender_id: u(messageOf(review.message_id).user_id),
    reviewed_by_user_id: u(review.reviewer_id),
    verdict: review.verdict === 'done' ? TodoReviewVerdict.approved : TodoReviewVerdict.returned,
    reviewed_at: review.created_at,
  }))

// Where each person had read to. A message that is gone leaves them at the start, as everything left is newer.
const cursorRows = new Map<Id, Insertable<Database['sync.read_cursor']>>()
const addCursor = (
  userId: Id,
  roomId: Id,
  lastReadId: Id | null,
  threadId: Id | null = null,
  threadUserId: Id | null = null,
) => {
  const seq = lastReadId && roomOfMessage.get(lastReadId) === roomId ? (seqOf.get(lastReadId) ?? 0) : 0
  const id = makeReadCursorId(u(userId), roomId, threadId, threadUserId ? u(threadUserId) : null)
  cursorRows.set(id, {
    id,
    user_id: u(userId),
    room_id: roomId,
    thread_id: threadId,
    thread_user_id: threadUserId ? u(threadUserId) : null,
    read_seq: seq,
    received_seq: seq,
  })
}
const preferenceRows: Insertable<Database['sync.room_preference']>[] = []
for (const state of readStates) {
  if (!regularRoomIds.has(state.room_id)) continue
  addCursor(state.user_id, state.room_id, state.last_read_message_id)
  const level = NOTIFICATION_LEVELS[state.notifications]
  if (level) {
    preferenceRows.push({
      id: makeKeyedId('room_preference', u(state.user_id), state.room_id),
      user_id: u(state.user_id),
      room_id: state.room_id,
      notification_level: level,
      updated_at: now,
    })
  }
}
for (const state of threadReadStates) {
  const roomId = roomOfMessage.get(state.thread_id)
  if (!roomId || supportRoomIds.has(state.room_id)) continue
  addCursor(state.user_id, roomId, state.last_read_message_id, state.thread_id, state.thread_user_id)
}
for (const state of supportReadStates) {
  const room = supportRooms.get(`${state.workspace_id}:${state.person_id}`)
  if (room) addCursor(state.user_id, room.id, state.last_read_message_id)
}

const savedRows = saved
  .filter((row) => liveMessage(row.message_id))
  .map((row): Insertable<Database['sync.saved_message']> => ({
    id: makeKeyedId('saved_message', u(row.user_id), row.message_id),
    user_id: u(row.user_id),
    message_id: row.message_id,
    room_id: roomIdOf(row.message_id),
    remind_at: row.remind_at,
    saved_at: row.created_at,
  }))
const pendingReminders = saved.filter((row) => liveMessage(row.message_id) && row.remind_at && !row.reminded_at)

const liveScheduled = scheduled.filter((row) => regularRoomIds.has(row.room_id))
const scheduledRows = liveScheduled.map((row): Insertable<Database['sync.scheduled_message']> => ({
  id: row.id,
  room_id: row.room_id,
  workspace_id: must(roomsById.get(row.room_id), `room ${row.room_id}`).workspace_id,
  user_id: u(row.user_id),
  content: toJalwaText(row.content, u),
  reply_to_message_id:
    row.reply_to_message_id && roomOfMessage.has(row.reply_to_message_id) ? row.reply_to_message_id : null,
  send_at: row.scheduled_for,
  created_at: row.created_at,
}))
const scheduledFilesDropped = liveScheduled.filter((row) => json(row.attachments)).length

const liveInvites = invites.filter((invite) => workspacesById.has(invite.workspace_id))
const inviteIds = new Set(liveInvites.map((invite) => invite.id))

// The archive of what edited and deleted messages said, with the files they had
const revisionRows: Insertable<Database['app.message_revision']>[] = []
for (const revision of revisions) {
  const roomId =
    roomOfMessage.get(revision.message_id) ?? (regularRoomIds.has(revision.room_id) ? revision.room_id : null)
  const reason = REVISION_REASONS[revision.kind]
  if (!roomId || !reason) continue
  const storedFileIds: Id[] = []
  for (const attachment of revision.attachments ?? []) {
    const where = {
      workspaceId: revision.workspace_id,
      roomId: revision.room_id,
      userId: revision.author_id,
      createdAt: revision.archived_at,
    }
    if ((await storeFile(attachment, where)) !== null) storedFileIds.push(attachment.id)
  }
  revisionRows.push({
    message_id: revision.message_id,
    room_id: roomId,
    author_user_id: u(revision.author_id),
    content: toJalwaText(revision.content, u),
    reason,
    revised_by_user_id: revision.changed_by ? u(revision.changed_by) : null,
    stored_file_ids: storedFileIds,
    created_at: revision.archived_at,
  })
}

// Maktab's audit log, for each kind Jalwa records too, under Jalwa's action, subject and detail names. The rest, such as
// each message sent, are left behind, as Jalwa does not record them. Jalwa's log can never be changed, so it holds ids
// and settings only, never anything about a person that must leave when their account is deleted.
type AuditSubject =
  | 'organisation'
  | 'workspace'
  | 'room'
  | 'user'
  | 'invite'
  | 'label'
  | 'message'
  | 'poll'
  | 'todo'
  | 'scheduled_message'
const JALWA_ACTIONS: Record<string, [action: string, subject: AuditSubject] | undefined> = {
  organisation_created: ['organisation.create', 'organisation'],
  organisation_updated: ['organisation.update', 'organisation'],
  owner_added: ['organisation.add_owner', 'user'],
  owner_removed: ['organisation.remove_owner', 'user'],
  workspace_created: ['workspace.create', 'workspace'],
  workspace_renamed: ['workspace.update', 'workspace'],
  invite_sent: ['member.invite', 'invite'],
  invite_revoked: ['member.revoke_invite', 'invite'],
  invite_accepted: ['member.accept_invite', 'invite'],
  member_removed: ['member.remove', 'user'],
  member_linked: ['member.link_account', 'user'],
  member_unlinked: ['member.unlink_account', 'user'],
  account_created: ['member.create_managed_account', 'user'],
  account_password_reset: ['member.reset_password', 'user'],
  account_updated: ['member.update_profile', 'user'],
  members_bulk_changed: ['member.bulk_change', 'workspace'],
  room_created: ['room.create', 'room'],
  room_updated: ['room.update', 'room'],
  room_deleted: ['room.delete', 'room'],
  room_member_added: ['room.add_member', 'user'],
  room_member_removed: ['room.remove_member', 'user'],
  group_created: ['label.create', 'label'],
  group_updated: ['label.update', 'label'],
  group_deleted: ['label.delete', 'label'],
  folder_created: ['label.create', 'label'],
  folder_updated: ['label.update', 'label'],
  folder_deleted: ['label.delete', 'label'],
  group_added_to_room: ['room.add_person_label', 'room'],
  group_removed_from_room: ['room.remove_person_label', 'room'],
  message_deleted: ['message.delete', 'message'],
  message_pinned: ['message.pin', 'message'],
  message_unpinned: ['message.unpin', 'message'],
  reaction_changed: ['reaction.change', 'message'],
  reaction_removed: ['reaction.remove', 'message'],
  poll_closed: ['poll.close', 'poll'],
  poll_vote_changed: ['poll.change_vote', 'poll'],
  poll_vote_removed: ['poll.retract_vote', 'poll'],
  todo_closed: ['todo.close', 'todo'],
  todo_due_changed: ['todo.set_due', 'todo'],
  todo_reviewed: ['todo.review', 'user'],
  todo_undone: ['todo.remove_response', 'user'],
  todo_unsubmitted: ['todo.remove_response', 'user'],
  scheduled_message_cancelled: ['scheduled_message.cancel', 'scheduled_message'],
  scheduled_message_moved: ['scheduled_message.reschedule', 'scheduled_message'],
  scheduled_message_dropped: ['scheduled_message.reject', 'scheduled_message'],
}
// The detail holding the new value, which Jalwa calls `to`
const NEW_VALUE_DETAILS: Record<string, string | undefined> = {
  reaction_changed: 'emoji',
  poll_vote_changed: 'option_ids',
  todo_due_changed: 'due_at',
  scheduled_message_moved: 'scheduled_for',
}
const PERSONAL_KEYS = new Set(['name', 'preferred_name', 'title', 'email', 'username', 'digest_email', 'tags'])
// Maktab's detail names that Jalwa calls something else; the rest are only made camel case
const DETAIL_NAMES: Record<string, string | undefined> = {
  code: 'handle',
  linked_to_user_id: 'mainUserId',
  group_id: 'labelId',
  folder_id: 'labelId',
  reason: 'reasonCode',
}
const camelCase = (key: string) => key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase())

const jalwaActionOf = (event: (typeof auditEvents)[number]) => {
  const role = event.details?.role as { from: string; to: string } | undefined
  if (event.kind === 'room_member_role_changed' && role) {
    return [role.to === 'admin' ? 'room.add_admin' : 'room.remove_admin', 'user'] as const
  }
  if (event.kind === 'member_updated' && role) return ['member.set_role', 'user'] as const
  // A poll's task is the poll asking people to vote, which only closing logs
  if (event.kind.startsWith('todo_') && event.message_id && messagesById.get(event.message_id)?.poll) {
    return event.kind === 'todo_closed' ? (['poll.close', 'poll'] as const) : undefined
  }
  return JALWA_ACTIONS[event.kind]
}

const auditRows = auditEvents.flatMap((event): Insertable<Database['app.audit_event']>[] => {
  const jalwaAction = jalwaActionOf(event)
  if (!jalwaAction) return []
  const workspace = event.workspace_id ? workspacesById.get(event.workspace_id) : undefined
  if (event.workspace_id && !workspace) return []
  const organisationId = workspace?.organisation_id ?? event.organisation_id
  if (organisationId && !organisationIds.has(organisationId)) return []
  // An event with neither belongs to someone's own account, and comes only with someone the import brings
  const actorId = event.actor_id && namedUserIds.has(event.actor_id) ? u(event.actor_id) : null
  if (!organisationId && !actorId) return []
  const userId = (id: Id) => userIds.get(id) ?? id
  const targetUserId = event.target_user_id ? userId(event.target_user_id) : null

  const details: Record<string, unknown> = { roomId: event.room_id, messageId: event.message_id, targetUserId }
  for (const [key, value] of Object.entries(event.details ?? {})) {
    if (PERSONAL_KEYS.has(key)) continue
    const name = key === NEW_VALUE_DETAILS[event.kind] ? 'to' : (DETAIL_NAMES[key] ?? camelCase(key))
    details[name] = key === 'linked_to_user_id' && typeof value === 'string' ? userId(value) : value
  }
  if (jalwaAction[0].startsWith('todo.')) details.todoId = event.message_id
  if (details.verdict === 'done') details.verdict = TodoReviewVerdict.approved

  const role = event.details?.role as { from: string; to: string } | undefined
  if (event.kind === 'member_updated' && role) Object.assign(details, { from: role.from, to: role.to })
  if (role) details.role = null
  const author = event.kind === 'message_deleted' && event.message_id && messagesById.get(event.message_id)?.user_id
  if (author) details.authorUserId = userId(author)
  const [jalwaName, subjectType] = jalwaAction
  const action = author && author !== event.actor_id ? 'message.delete_any' : jalwaName
  // The app dropped a scheduled message, which Maktab named its author as the target of
  if (event.kind === 'scheduled_message_dropped' && targetUserId) details.authorUserId = targetUserId

  const subjectIds: Record<AuditSubject, unknown> = {
    organisation: organisationId,
    workspace: event.workspace_id,
    room: event.room_id,
    user: targetUserId ?? actorId,
    invite: details.inviteId,
    label: details.labelId,
    message: event.message_id,
    // A poll and a task have their message's id
    poll: event.message_id,
    todo: event.message_id,
    scheduled_message: details.scheduledMessageId,
  }
  const subjectId = subjectIds[subjectType]
  if (typeof subjectId !== 'string') return []

  return [
    {
      id: event.id,
      organisation_id: organisationId,
      workspace_id: event.workspace_id,
      actor_user_id: actorId,
      action,
      subject_type: subjectType,
      subject_id: subjectId,
      details: JSON.stringify(Object.fromEntries(Object.entries(details).filter(([, value]) => value != null))),
      created_at: event.created_at,
    },
  ]
})

// Read last, once every row above has named the people it needs
const importedUsers = users.filter((user) => namedUserIds.has(user.id) && !jalwaIdByEmail.has(emailOf(user)))

try {
  await db.transaction().execute(async (trx) => {
    await insertAll(
      trx,
      'app.user',
      importedUsers.map((user) => ({
        id: user.id,
        email: emailOf(user),
        name: user.name,
        preferred_name: user.preferred_name,
        title: user.title,
        digest_email: user.deleted_at ? null : user.digest_email,
        first_signed_in_at: firstSignInOf.get(user.id) ?? null,
        created_at: user.created_at,
        updated_at: user.updated_at,
        deleted_at: user.deleted_at,
      })),
    )
    // Maktab's scrypt hashes, which sign-in rehashes. A managed account that never signed in still has its slip's password
    await insertAll(
      trx,
      'app.password_credential',
      importedUsers.flatMap((user) =>
        user.password_hash && !user.deleted_at
          ? [
              {
                user_id: user.id,
                password_hash: user.password_hash,
                must_change: user.managed_organisation_id !== null && !firstSignInOf.has(user.id),
              },
            ]
          : [],
      ),
    )
    await insertAll(
      trx,
      'sync.user_preference',
      importedUsers
        .filter((user) => !user.deleted_at)
        .map((user) => ({
          id: makeKeyedId('user_preference', user.id),
          user_id: user.id,
          digest:
            user.email_notifications_enabled && (user.email || user.digest_email)
              ? DigestFrequency.daily
              : DigestFrequency.off,
          updated_at: now,
        })),
    )
    await insertAll(trx, 'app.organisation', organisationRows)
    await insertAll(trx, 'app.role', roleRows)
    await insertAll(trx, 'sync.organisation_member', [...organisationMemberRows.values()])
    await insertAll(trx, 'app.workspace', workspaceRows)
    await insertAll(trx, 'sync.workspace_member', workspaceMemberRows)
    await insertAll(trx, 'sync.label_group', labelGroupRows)
    await insertAll(trx, 'sync.label', labelRows)
    await insertAll(
      trx,
      'app.person_label_setting',
      labelRows.flatMap((label) =>
        label.id && label.applies_to === LabelAppliesTo.people ? [{ label_id: label.id, shown_beside_name: true }] : [],
      ),
    )
    await insertAll(trx, 'app.person_label', [...personLabelRows.values()])
    await insertAll(trx, 'app.room', roomRows)
    await insertAll(trx, 'app.room_label', roomLabelRows)
    await insertAll(trx, 'app.room_person_label', roomPersonLabelRows)
    await insertAll(trx, 'app.room_member_source', [...sourceRows.values()])
    await insertAll(trx, 'sync.room_member', roomMemberRows)
    await insertAll(trx, 'sync.message', messageRows)
    await insertAll(trx, 'sync.room_event', eventRows)
    await insertAll(trx, 'app.stored_file', [...fileRows.values()])
    await insertAll(trx, 'sync.attachment', attachmentRows)
    await insertAll(trx, 'sync.poll', pollRows)
    await insertAll(trx, 'sync.poll_vote', voteRows)
    await insertAll(trx, 'sync.message_pin', pinRows)
    await insertAll(trx, 'sync.todo', todoRows)
    await insertAll(trx, 'sync.todo_response', responseRows)
    await insertAll(trx, 'sync.todo_review', reviewRows)
    await insertAll(trx, 'sync.message_reaction', reactionRows)
    await insertAll(trx, 'sync.read_cursor', [...cursorRows.values()])
    await insertAll(trx, 'sync.room_preference', preferenceRows)
    await insertAll(trx, 'sync.saved_message', savedRows)
    await insertAll(trx, 'sync.scheduled_message', scheduledRows)
    await insertAll(
      trx,
      'app.invite',
      liveInvites.map((invite) => ({
        id: invite.id,
        organisation_id: organisationOf(invite.workspace_id),
        workspace_id: invite.workspace_id,
        email: invite.email.toLowerCase(),
        role: invite.role,
        member_expires_at: invite.expires_at,
        invited_by_user_id: u(invite.created_by),
        created_at: invite.created_at,
        expires_at: new Date(now.getTime() + 30 * 24 * HOUR_MS),
      })),
    )
    await insertAll(
      trx,
      'app.invite_room',
      inviteRooms
        .filter((row) => inviteIds.has(row.invite_id) && regularRoomIds.has(row.room_id))
        .map((row) => ({ invite_id: row.invite_id, room_id: row.room_id })),
    )
    await insertAll(
      trx,
      'app.invite_label',
      inviteGroups
        .filter((row) => inviteIds.has(row.invite_id) && labelIds.has(row.group_id))
        .map((row) => ({ invite_id: row.invite_id, label_id: row.group_id })),
    )
    await insertAll(trx, 'app.message_revision', revisionRows)
    await insertAll(trx, 'app.audit_event', auditRows)

    for (const row of liveScheduled) {
      await enqueue(
        trx,
        sendScheduledMessageJob,
        { scheduledMessageId: row.id },
        { dueAt: row.scheduled_for, key: `send_scheduled_message:${row.id}` },
      )
    }
    for (const todo of todoRows) {
      if (!todo.closed_at) await enqueueTodoDueReminder(trx, { todoId: todo.id, dueAt: todo.due_at ?? null })
    }
    for (const poll of pollRows) {
      if (!poll.asks_votes) continue
      await enqueuePollVoteReminder(trx, {
        id: poll.id,
        created_at: must(poll.created_at, `created_at of poll ${poll.id}`),
        closes_at: poll.closes_at ?? null,
        closed_at: poll.closed_at ?? null,
      })
    }
    for (const row of pendingReminders) {
      await enqueueSavedReminder(trx, {
        savedMessageId: makeKeyedId('saved_message', u(row.user_id), row.message_id),
        remindAt: row.remind_at,
      })
    }

    // Checks the deferred linked-account rules now, since a dry run never commits
    await sql`SET CONSTRAINTS ALL IMMEDIATE`.execute(trx)
    if (!args.save) throw new DryRun()
  })
} catch (error) {
  if (!(error instanceof DryRun)) throw error
  console.log('[IMPORT] Dry run, nothing saved. Pass --save to import, copy files and project.')
}

if (args.save) {
  try {
    await project([...organisationIds])
  } catch (error) {
    console.error('[IMPORT] The data is saved but not all projected. Run again with --repair-only.')
    throw error
  }
}

console.log(
  `[IMPORT] ${existingUsers.length} people already had a Jalwa account. ${missingFiles.size} files were gone from Maktab's storage. ${scheduledFilesDropped} scheduled messages lost their files.`,
)
await Promise.all([db.destroy(), maktab.end()])
