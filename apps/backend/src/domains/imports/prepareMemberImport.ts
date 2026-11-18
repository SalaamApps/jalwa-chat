import { LabelAppliesTo } from '@jalwa/shared/labels'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import { WorkspaceRole } from '@jalwa/shared/roles'
import { RoomKind } from '@jalwa/shared/rooms'
import { z } from 'zod'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import type { MemberImportRow } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import ValidationError from '../../errors/ValidationError.ts'
import { EMAIL_MAX_LENGTH, MEMBER_IMPORT_ROWS_MAX } from '../../limits.ts'
import { NameSchema, UsernameSchema } from '../../http/validators.ts'
import normaliseEmail from '../accounts/normaliseEmail.ts'
import parseCsv from './parseCsv.ts'

// The columns a member CSV may have, in any order. The export writes the same ones.
export const MEMBER_CSV_COLUMNS = ['name', 'email', 'username', 'role', 'guest_until', 'labels', 'rooms'] as const
// Labels and rooms are named, several to a cell
const LIST_SEPARATOR = ';'

export type PreparedRow = MemberImportRow & {
  // Rooms the person will be in from the rooms named and the rooms their labels fill
  roomCount: number
  problems: string[]
}

/**
 * Reads a member CSV and checks every row without changing anything, for the preview and before an import. Each row
 * has an email, which sends an invite, or a username, which makes a managed account. Labels and rooms are found by
 * name among the workspace's and the organisation's. Each row says how many rooms the person will join, and what is
 * wrong with it, if anything.
 */
const prepareMemberImport = async (
  db: DatabaseExecutor,
  actor: Actor,
  { workspaceId, csv }: { workspaceId: string; csv: string },
) => {
  const workspace = await db
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  const organisationId = workspace.organisation_id
  const target = { type: 'workspace', organisationId, workspaceId } as const
  if (!can(actor, 'member.invite', target) && !can(actor, 'member.manage_accounts', target)) {
    throw new ForbiddenError()
  }

  const [header = [], ...lines] = parseCsv(csv)
  const columns = header.map((name) => name.trim().toLowerCase())
  const unknown = columns.filter((name) => !(MEMBER_CSV_COLUMNS as readonly string[]).includes(name))
  if (unknown.length > 0 || !columns.includes('name')) {
    throw new ValidationError([
      { path: 'csv', message: `The first line names the columns: ${MEMBER_CSV_COLUMNS.join(', ')}.` },
    ])
  }
  if (lines.length === 0 || lines.length > MEMBER_IMPORT_ROWS_MAX) {
    throw new ValidationError([{ path: 'csv', message: `Import 1 to ${MEMBER_IMPORT_ROWS_MAX} people at a time.` }])
  }

  const [labels, rooms, labelRooms, existing] = await Promise.all([
    db
      .selectFrom('sync.label')
      .select(['id', 'name'])
      .where('organisation_id', '=', organisationId)
      .where('applies_to', '=', LabelAppliesTo.people)
      .where('archived_at', 'is', null)
      .where((eb) => eb.or([eb('workspace_id', 'is', null), eb('workspace_id', '=', workspaceId)]))
      .execute(),
    db
      .selectFrom('app.room')
      .select(['id', 'name'])
      .where('workspace_id', '=', workspaceId)
      .where('deleted_at', 'is', null)
      .where('kind', '!=', RoomKind.support)
      .execute(),
    db
      .selectFrom('app.room_person_label')
      .innerJoin('app.room', 'app.room.id', 'app.room_person_label.room_id')
      .select(['app.room_person_label.label_id', 'app.room_person_label.room_id'])
      .where('app.room.workspace_id', '=', workspaceId)
      .where('app.room.deleted_at', 'is', null)
      .execute(),
    db
      .selectFrom('sync.organisation_member')
      .leftJoin('app.user', 'app.user.id', 'sync.organisation_member.user_id')
      .leftJoin('sync.workspace_member', (join) =>
        join
          .onRef('sync.workspace_member.user_id', '=', 'sync.organisation_member.user_id')
          .on('sync.workspace_member.workspace_id', '=', workspaceId),
      )
      .select([
        'sync.organisation_member.username',
        'app.user.email',
        'sync.workspace_member.id as workspace_member_id',
      ])
      .where('sync.organisation_member.organisation_id', '=', organisationId)
      .execute(),
  ])

  const byName = (items: { id: string; name: string }[]) =>
    new Map(items.map((item) => [item.name.trim().toLowerCase(), item.id]))
  const labelIdByName = byName(labels)
  const roomIdByName = byName(rooms)
  const takenUsernames = new Set(existing.flatMap((row) => (row.username ? [row.username] : [])))
  const memberEmails = new Set(existing.flatMap((row) => (row.email && row.workspace_member_id ? [row.email] : [])))
  const seen = new Set<string>()

  const rows = lines.map((cells, index): PreparedRow => {
    const cell = (column: (typeof MEMBER_CSV_COLUMNS)[number]) => {
      const position = columns.indexOf(column)
      return position === -1 ? '' : (cells[position] ?? '').trim()
    }
    const list = (column: 'labels' | 'rooms') =>
      cell(column)
        .split(LIST_SEPARATOR)
        .map((name) => name.trim())
        .filter(Boolean)
    const problems: string[] = []

    const name = NameSchema.safeParse(cell('name'))
    if (!name.success) problems.push('Give a name.')

    const rawEmail = cell('email')
    const rawUsername = cell('username')
    const email = rawEmail ? z.email().max(EMAIL_MAX_LENGTH).safeParse(rawEmail) : null
    const username = rawUsername ? UsernameSchema.safeParse(rawUsername) : null
    if (!email === !username) problems.push('Give an email address or a username, not both.')
    if (email && !email.success) problems.push('The email address is not valid.')
    if (username && !username.success) problems.push('The username is not valid.')
    const normalisedEmail = email?.success ? normaliseEmail(email.data) : null
    const normalisedUsername = username?.success ? username.data : null

    if (normalisedEmail && !can(actor, 'member.invite', target)) problems.push('You cannot invite people here.')
    if (normalisedUsername && !can(actor, 'member.manage_accounts', target)) {
      problems.push('You cannot make managed accounts here.')
    }
    if (normalisedEmail && memberEmails.has(normalisedEmail)) problems.push('Already in this workspace.')
    if (normalisedUsername && takenUsernames.has(normalisedUsername)) problems.push('That username is taken.')
    const key = normalisedEmail ?? `username:${normalisedUsername ?? ''}`
    if (seen.has(key)) problems.push('This person is on an earlier line too.')
    seen.add(key)

    const parsedRole = z.enum(WorkspaceRole).safeParse(cell('role') || WorkspaceRole.member)
    const role = parsedRole.success ? parsedRole.data : WorkspaceRole.member
    if (!parsedRole.success) problems.push('The role is admin or member.')
    if (role === WorkspaceRole.admin && normalisedUsername) problems.push('A managed account is a member.')

    const guestUntil = cell('guest_until')
    const memberExpiresAt = guestUntil ? new Date(guestUntil) : null
    if (memberExpiresAt && (Number.isNaN(memberExpiresAt.getTime()) || memberExpiresAt.getTime() <= Date.now())) {
      problems.push('The guest end date has to be a date in the future.')
    }

    const labelNames = list('labels')
    const labelIds = labelNames.flatMap((labelName) => labelIdByName.get(labelName.toLowerCase()) ?? [])
    if (labelIds.length !== labelNames.length) problems.push('A label is not one for people here.')
    if (labelIds.length > 0 && !can(actor, 'label.manage', target)) problems.push('You cannot label people here.')

    const roomNames = list('rooms')
    const roomIds = roomNames.flatMap((roomName) => roomIdByName.get(roomName.toLowerCase()) ?? [])
    if (roomIds.length !== roomNames.length) problems.push('A room is not in this workspace.')
    const roomsJoined = new Set([
      ...roomIds,
      ...labelRooms.filter((row) => labelIds.includes(row.label_id)).map((row) => row.room_id),
    ])

    return {
      line: index + 2,
      name: name.success ? name.data : '',
      email: normalisedEmail,
      username: normalisedUsername,
      role,
      memberExpiresAt:
        memberExpiresAt && !Number.isNaN(memberExpiresAt.getTime()) ? memberExpiresAt.toISOString() : null,
      labelIds: [...new Set(labelIds)],
      roomIds: [...new Set(roomIds)],
      roomCount: roomsJoined.size,
      problems,
    }
  })

  return { organisationId, rows }
}

export default prepareMemberImport
