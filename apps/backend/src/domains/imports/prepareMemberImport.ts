import { EMAIL_MAX_LENGTH } from '@jalwa/shared/limits'
import { MEMBER_CSV_COLUMNS, MEMBER_CSV_LIST_SEPARATOR } from '@jalwa/shared/memberCsv'
import { LabelAppliesTo } from '@jalwa/shared/labels'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import mayGiveRole from '@jalwa/shared/permissions/mayGiveRole'
import { BuiltInRole, MemberStatus, WorkspaceRole } from '@jalwa/shared/roles'
import { RoomKind } from '@jalwa/shared/rooms'
import { z } from 'zod'
import reachedUserIds from '../../permissions/reachedUserIds.ts'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import type { MemberImportRow } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import ValidationError from '../../errors/ValidationError.ts'
import { MEMBER_IMPORT_ROWS_MAX } from '../../limits.ts'
import { NameSchema, UsernameSchema } from '../../http/validators.ts'
import normaliseEmail from '../accounts/normaliseEmail.ts'
import parseCsv, { readCsvField } from './parseCsv.ts'

export type PreparedRow = MemberImportRow & {
  // Rooms the person will be in from the rooms named and the rooms their labels fill
  roomCount: number
  problems: string[]
}

const NO_MAIN_ACCOUNT = 'Nobody in this workspace signs in with the looked-after-by email or username.'

/**
 * Reads a member CSV and checks every row without changing anything, for the preview and before an import. Each row
 * has an email, which sends an invite, or a username, which makes a managed account, or adds one already in another
 * workspace the admin runs. Labels and rooms are found by name among the workspace's and the organisation's. A
 * managed account can name, by email or username, someone in the workspace who looks after it. Each row says how many rooms the
 * person will join, and what is wrong with it, if anything.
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

  const [header, ...lines] = parseCsv(csv)
  const columns = (header?.fields ?? []).map((name) => name.trim().toLowerCase())
  const unknown = columns.filter((name) => !(MEMBER_CSV_COLUMNS as readonly string[]).includes(name))
  if (unknown.length > 0 || !columns.includes('name')) {
    throw new ValidationError([
      { path: 'csv', message: `The first line names the columns: ${MEMBER_CSV_COLUMNS.join(', ')}.` },
    ])
  }
  if (lines.length === 0 || lines.length > MEMBER_IMPORT_ROWS_MAX) {
    throw new ValidationError([{ path: 'csv', message: `Import 1 to ${MEMBER_IMPORT_ROWS_MAX} people at a time.` }])
  }

  const [roles, labels, rooms, labelRooms, existing] = await Promise.all([
    db
      .selectFrom('app.role')
      .select(['id', 'name', 'built_in', 'actions', 'reach'])
      .where('organisation_id', '=', organisationId)
      .where('deleted_at', 'is', null)
      .orderBy('name')
      .execute(),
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
        'sync.organisation_member.user_id',
        'sync.organisation_member.username',
        'sync.organisation_member.managed',
        'sync.organisation_member.status',
        'app.user.email',
        'sync.workspace_member.id as workspace_member_id',
        'sync.workspace_member.linked_to_user_id',
      ])
      .where('sync.organisation_member.organisation_id', '=', organisationId)
      .execute(),
  ])

  // The workspaces of managed accounts already in the organisation but not here, which a row may add here
  const elsewhereIds = existing.filter((row) => row.managed && !row.workspace_member_id).map((row) => row.user_id)
  const elsewhere =
    elsewhereIds.length === 0
      ? []
      : await db
          .selectFrom('sync.workspace_member')
          .select(['user_id', 'workspace_id', 'linked_to_user_id'])
          .where('organisation_id', '=', organisationId)
          .where('user_id', 'in', elsewhereIds)
          .execute()

  // Names are not unique, so every match is kept and a name that matches two is a problem rather than a guess
  const groupByName = (items: { id: string; name: string }[]) =>
    Map.groupBy(items, (item) => item.name.trim().toLowerCase())
  const labelsByName = groupByName(labels)
  const roomsByName = groupByName(rooms)
  const accountsByUsername = new Map(existing.flatMap((row) => (row.username ? [[row.username, row] as const] : [])))
  const membersByEmail = new Map(
    existing.flatMap((row) => (row.email && row.workspace_member_id ? [[row.email, row] as const] : [])),
  )
  const membersByUsername = new Map(
    existing.flatMap((row) => (row.username && row.workspace_member_id ? [[row.username, row] as const] : [])),
  )
  // By name, then by the built-in words files from before roles had names use, such as member, where no role has
  // that name
  const rolesByName = new Map([
    ...roles.flatMap((role) => (role.built_in ? [[role.built_in, role] as const] : [])),
    ...roles.map((role) => [role.name.trim().toLowerCase(), role] as const),
  ])
  const standardRole = roles.find((role) => role.built_in === BuiltInRole.member)
  const seen = new Set<string>()
  // A role that reaches only some people links only those, and brings in no account from elsewhere
  const reached = reachedUserIds(db, actor, { organisationId, workspaceId })
  const reachedIds = reached
    ? new Set(
        (await db.selectFrom(reached.as('reached')).select('reached.user_id').execute()).map((row) => row.user_id),
      )
    : null

  const rows = lines.map(({ line, fields: cells }): PreparedRow => {
    const cell = (column: (typeof MEMBER_CSV_COLUMNS)[number]) => {
      const position = columns.indexOf(column)
      return position === -1 ? '' : readCsvField(cells[position] ?? '')
    }
    const list = (column: 'labels' | 'rooms') =>
      cell(column)
        .split(MEMBER_CSV_LIST_SEPARATOR)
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
    if (normalisedEmail && membersByEmail.has(normalisedEmail)) problems.push('Already in this workspace.')

    // A username already in the organisation is someone who is here already, or a managed account to add here
    const account = normalisedUsername ? accountsByUsername.get(normalisedUsername) : undefined
    const accountWorkspaces = elsewhere.filter((row) => row.user_id === account?.user_id)
    const fromWorkspaceId =
      accountWorkspaces.find(({ workspace_id: fromId }) =>
        can(actor, 'member.manage_accounts', { type: 'workspace', organisationId, workspaceId: fromId }),
      )?.workspace_id ?? null
    if (account?.workspace_member_id) problems.push('Already in this workspace.')
    else if (account && !account.managed) problems.push('That username is taken.')
    else if (account && account.status !== MemberStatus.active) problems.push('That account is suspended.')
    else if (account && (!fromWorkspaceId || reachedIds)) {
      problems.push('That username is taken by an account in a workspace you don’t run.')
    }

    const lookedAfterBy = cell('looked_after_by')
    // An email, or the username of a parent with a managed account of their own
    const lookedAfterByUsername =
      lookedAfterBy && !lookedAfterBy.includes('@') ? lookedAfterBy.trim().toLowerCase() : null
    const main = lookedAfterByUsername
      ? membersByUsername.get(lookedAfterByUsername)
      : membersByEmail.get(normaliseEmail(lookedAfterBy))
    if (lookedAfterBy) {
      if (!normalisedUsername) problems.push('Only a managed account is looked after by someone.')
      else if (!main) problems.push(NO_MAIN_ACCOUNT)
      else if (main.status !== MemberStatus.active || main.linked_to_user_id) {
        problems.push('That person can’t look after an account.')
      }
      if (!can(actor, 'member.link', target)) problems.push('You cannot link accounts here.')
      else if (main && reachedIds && !reachedIds.has(main.user_id)) {
        problems.push(NO_MAIN_ACCOUNT)
      }
      if (account && accountWorkspaces.some((row) => row.linked_to_user_id)) {
        problems.push('Someone looks after this account already, in its other workspace.')
      }
    }
    const key = normalisedEmail ?? `username:${normalisedUsername ?? ''}`
    if (seen.has(key)) problems.push('This person is on an earlier line too.')
    seen.add(key)

    const roleName = cell('role').trim().toLowerCase()
    const role = roleName ? rolesByName.get(roleName) : standardRole
    if (!role) problems.push(`The role is one of ${roles.map((each) => each.name).join(', ')}.`)
    else if (!mayGiveRole(actor, workspaceId, role)) problems.push('You cannot give that role.')
    if (role && role.id !== standardRole?.id && normalisedUsername) {
      problems.push('A managed account starts as a standard user. Change its role on its page.')
    }

    const guestUntil = cell('guest_until')
    const memberExpiresAt = guestUntil ? new Date(guestUntil) : null
    if (memberExpiresAt && (Number.isNaN(memberExpiresAt.getTime()) || memberExpiresAt.getTime() <= Date.now())) {
      problems.push('The guest end date has to be a date in the future.')
    }

    const labelNames = list('labels')
    const labelMatches = labelNames.map((labelName) => labelsByName.get(labelName.toLowerCase()) ?? [])
    const labelIds = labelMatches.flatMap((matches) => (matches.length === 1 ? matches.map((label) => label.id) : []))
    if (labelMatches.some((matches) => matches.length === 0)) problems.push('A label is not one for people here.')
    for (const [index, matches] of labelMatches.entries()) {
      if (matches.length > 1) problems.push(`More than one label is called ${labelNames[index]}. Rename one first.`)
    }
    if (labelIds.length > 0 && !can(actor, 'label.manage', target)) problems.push('You cannot label people here.')

    const roomNames = list('rooms')
    const roomMatches = roomNames.map((roomName) => roomsByName.get(roomName.toLowerCase()) ?? [])
    const roomIds = roomMatches.flatMap((matches) => (matches.length === 1 ? matches.map((room) => room.id) : []))
    if (roomMatches.some((matches) => matches.length === 0)) problems.push('A room is not in this workspace.')
    for (const [index, matches] of roomMatches.entries()) {
      if (matches.length > 1) problems.push(`More than one room is called ${roomNames[index]}. Rename one first.`)
    }
    const roomsJoined = new Set([
      ...roomIds,
      ...labelRooms.filter((row) => labelIds.includes(row.label_id)).map((row) => row.room_id),
    ])

    return {
      line,
      name: name.success ? name.data : '',
      email: normalisedEmail,
      username: normalisedUsername,
      role: role?.actions.includes('room.read_all') ? WorkspaceRole.admin : WorkspaceRole.member,
      ...(role ? { roleId: role.id } : {}),
      memberExpiresAt:
        memberExpiresAt && !Number.isNaN(memberExpiresAt.getTime()) ? memberExpiresAt.toISOString() : null,
      labelIds: [...new Set(labelIds)],
      roomIds: [...new Set(roomIds)],
      existingUserId: account && fromWorkspaceId ? account.user_id : null,
      fromWorkspaceId: account ? fromWorkspaceId : null,
      lookedAfterByUserId: main?.user_id ?? null,
      roomCount: roomsJoined.size,
      problems,
    }
  })

  return { organisationId, rows }
}

export default prepareMemberImport
