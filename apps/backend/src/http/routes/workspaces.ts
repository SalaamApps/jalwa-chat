import { WorkspaceRole } from '@jalwa/shared/roles'
import { LocalTimeSchema } from '@jalwa/shared/uploads/tableSchemas'
import { RoomAudience, RoomHistory, RoomPostPermission } from '@jalwa/shared/rooms'
import { BULK_CHANGE_PEOPLE_MAX, EMAIL_MAX_LENGTH, GROUPING_GROUPS_MAX } from '@jalwa/shared/limits'
import { Hono } from 'hono'
import { z } from 'zod'

import listWorkspaceInvites from '../../domains/admin/listWorkspaceInvites.ts'
import listWorkspaceRoles from '../../domains/roles/listWorkspaceRoles.ts'
import listWorkspaceActivity from '../../domains/admin/listWorkspaceActivity.ts'
import listMemberDevices from '../../domains/admin/listMemberDevices.ts'
import listWorkspaceMembers from '../../domains/admin/listWorkspaceMembers.ts'
import listWorkspaceRooms from '../../domains/admin/listWorkspaceRooms.ts'
import addManagedAccountToWorkspace from '../../domains/members/addManagedAccountToWorkspace.ts'
import createManagedAccount from '../../domains/members/createManagedAccount.ts'
import inviteMember from '../../domains/members/inviteMember.ts'
import checkBulkChange from '../../domains/members/checkBulkChange.ts'
import startBulkChange from '../../domains/members/startBulkChange.ts'
import getArchivedFileDownloadUrl from '../../domains/archive/getArchivedFileDownloadUrl.ts'
import listArchive from '../../domains/archive/listArchive.ts'
import exportMembersCsv from '../../domains/imports/exportMembersCsv.ts'
import prepareMemberImport from '../../domains/imports/prepareMemberImport.ts'
import listMemberImports from '../../domains/imports/listMemberImports.ts'
import readMemberImport from '../../domains/imports/readMemberImport.ts'
import startMemberImport from '../../domains/imports/startMemberImport.ts'
import setDefaultGrouping from '../../domains/labels/setDefaultGrouping.ts'
import setPersonLabels from '../../domains/labels/setPersonLabels.ts'
import linkAccount from '../../domains/members/linkAccount.ts'
import openSupportConversation from '../../domains/support/openSupportConversation.ts'
import removeWorkspaceMember from '../../domains/members/removeWorkspaceMember.ts'
import setWorkspaceRole from '../../domains/members/setWorkspaceRole.ts'
import unlinkAccount from '../../domains/members/unlinkAccount.ts'
import createRoom from '../../domains/rooms/createRoom.ts'
import setAdminsHoldAll from '../../domains/workspaces/setAdminsHoldAll.ts'
import setSupportPushes from '../../domains/workspaces/setSupportPushes.ts'
import setWorkspaceSupport from '../../domains/workspaces/setWorkspaceSupport.ts'
import setWorkspaceQuietHours from '../../domains/workspaces/setWorkspaceQuietHours.ts'
import readWorkspaceSettings from '../../domains/workspaces/readWorkspaceSettings.ts'
import updateWorkspace from '../../domains/workspaces/updateWorkspace.ts'
import ValidationError from '../../errors/ValidationError.ts'
import { REQUEST_BODY_MAX_BYTES, ROOM_AUTO_DELETE_HOURS_MAX } from '../../limits.ts'
import parseIdParam from '../parseIdParam.ts'
import parseJson from '../parseJson.ts'
import requireActor, { type ActorEnv } from '../requireActor.ts'
import requireSession from '../requireSession.ts'
import { IdSchema, NameSchema, TimeZoneSchema, UsernameSchema } from '../validators.ts'

const UpdateWorkspaceSchema = z.object({
  name: NameSchema.optional(),
  timeZone: TimeZoneSchema.optional(),
})

const CreateRoomSchema = z.object({
  name: NameSchema,
  description: z.string().trim().max(1000).nullable().optional(),
  postPermission: z.enum(RoomPostPermission).default(RoomPostPermission.everyone),
  audience: z.enum(RoomAudience).default(RoomAudience.selected),
  memberUserIds: z.array(IdSchema).max(500).default([]),
  // Each label brings its holders in on its own, inside the one request
  personLabelIds: z.array(IdSchema).max(20).default([]),
  labelIds: z.array(IdSchema).max(100).default([]),
  autoDeleteHours: z.int().min(1).max(ROOM_AUTO_DELETE_HOURS_MAX).nullable().optional(),
  deleteAt: z.coerce.date().nullable().optional(),
})

const InviteMemberSchema = z.object({
  email: z.email().max(EMAIL_MAX_LENGTH),
  // A role of the organisation, or the built-in an app from before roles were given names; a standard user's without
  roleId: IdSchema.optional(),
  role: z.enum(WorkspaceRole).optional(),
  memberExpiresAt: z.coerce.date().nullable().optional(),
  roomIds: z.array(IdSchema).max(500).default([]),
  roomHistory: z.enum(RoomHistory).default(RoomHistory.full),
  labelIds: z.array(IdSchema).max(100).default([]),
})

const CreateManagedAccountSchema = z.object({
  name: NameSchema,
  username: UsernameSchema,
  roomIds: z.array(IdSchema).max(500).default([]),
  labelIds: z.array(IdSchema).max(100).default([]),
})

const AddManagedAccountSchema = z.object({
  fromWorkspaceId: IdSchema,
})

// A role of the organisation, or the built-in an app from before roles were given names
const SetWorkspaceRoleSchema = z
  .object({ roleId: IdSchema.optional(), role: z.enum(WorkspaceRole).optional() })
  .refine((body) => Object.keys(body).length === 1, { message: 'Give a role.' })

const SetLabelsSchema = z.object({
  labelIds: z.array(IdSchema).max(100),
})

const SetDefaultGroupingSchema = z.object({
  groupIds: z.array(IdSchema).max(GROUPING_GROUPS_MAX),
})

const ActivityQuerySchema = z.object({ beforeId: IdSchema.optional() })

const ArchiveQuerySchema = z.object({
  roomId: IdSchema.optional(),
  beforeId: IdSchema.optional(),
})

const QuietHoursSchema = z
  .object({ start: LocalTimeSchema.nullable(), end: LocalTimeSchema.nullable() })
  .refine(({ start, end }) => (start === null) === (end === null), { message: 'Set both times, or neither.' })

const MemberCsvSchema = z.object({ csv: z.string().min(1).max(REQUEST_BODY_MAX_BYTES) })

const BulkChangeSchema = z.object({
  userIds: z.array(IdSchema).min(1).max(BULK_CHANGE_PEOPLE_MAX),
  addLabelIds: z.array(IdSchema).max(100).default([]),
  removeLabelIds: z.array(IdSchema).max(100).default([]),
  addRoomIds: z.array(IdSchema).max(100).default([]),
  removeRoomIds: z.array(IdSchema).max(100).default([]),
  roomHistory: z.enum(RoomHistory).default(RoomHistory.full),
  // Says what it would do, and changes nothing
  preview: z.boolean().default(false),
})

const LinkAccountSchema = z.object({
  linkedUserId: IdSchema,
  mainUserId: IdSchema,
})

const workspaces = new Hono<ActorEnv>()
  .use(requireSession, requireActor)
  .get('/:workspaceId', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')

    return c.json({ workspace: await readWorkspaceSettings(c.var.db, c.var.actor, { workspaceId }) })
  })
  .patch('/:workspaceId', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const changes = await parseJson(c, UpdateWorkspaceSchema)

    const workspace = await c.var.db
      .transaction()
      .execute((trx) => updateWorkspace(trx, c.var.actor, { workspaceId, ...changes }))

    return c.json({ workspace: { id: workspace.id, name: workspace.name } })
  })
  .post('/:workspaceId/rooms', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const input = await parseJson(c, CreateRoomSchema)

    const room = await c.var.db.transaction().execute((trx) => createRoom(trx, c.var.actor, { workspaceId, ...input }))

    return c.json({ room }, 201)
  })
  .post('/:workspaceId/invites', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const input = await parseJson(c, InviteMemberSchema)

    const invite = await c.var.db
      .transaction()
      .execute((trx) =>
        inviteMember(trx, c.var.actor, { workspaceId, ...input, linkUrl: c.var.config.LINK_URL ?? null }),
      )

    return c.json(
      {
        invite: {
          id: invite.id,
          email: invite.email,
          role: invite.role,
          roleId: invite.role_id,
          expiresAt: invite.expires_at,
        },
      },
      201,
    )
  })
  .post('/:workspaceId/managed-accounts', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const input = await parseJson(c, CreateManagedAccountSchema)

    const result = await c.var.db
      .transaction()
      .execute((trx) => createManagedAccount(trx, c.var.actor, { workspaceId, ...input }))

    return c.json(result, 201)
  })
  .put('/:workspaceId/managed-accounts/:userId', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const userId = parseIdParam(c, 'userId', 'account')
    const { fromWorkspaceId } = await parseJson(c, AddManagedAccountSchema)

    await c.var.db
      .transaction()
      .execute((trx) => addManagedAccountToWorkspace(trx, c.var.actor, { workspaceId, userId, fromWorkspaceId }))

    return c.body(null, 204)
  })
  .post('/:workspaceId/links', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const input = await parseJson(c, LinkAccountSchema)

    await c.var.db.transaction().execute((trx) => linkAccount(trx, c.var.actor, { workspaceId, ...input }))

    return c.body(null, 204)
  })
  .delete('/:workspaceId/links/:linkedUserId', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const linkedUserId = parseIdParam(c, 'linkedUserId', 'member')

    await c.var.db.transaction().execute((trx) => unlinkAccount(trx, c.var.actor, { workspaceId, linkedUserId }))

    return c.body(null, 204)
  })
  .delete('/:workspaceId/members/:userId', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const userId = parseIdParam(c, 'userId', 'member')

    await c.var.db.transaction().execute((trx) => removeWorkspaceMember(trx, c.var.actor, { workspaceId, userId }))

    return c.body(null, 204)
  })
  .put('/:workspaceId/members/:userId/role', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const userId = parseIdParam(c, 'userId', 'member')
    const { roleId, role } = await parseJson(c, SetWorkspaceRoleSchema)

    const result = await c.var.db
      .transaction()
      .execute((trx) => setWorkspaceRole(trx, c.var.actor, { workspaceId, userId, roleId, role }))

    // A managed account made an admin gets a new password, on a slip for whoever made it one
    return result ? c.json(result) : c.body(null, 204)
  })
  .put('/:workspaceId/members/:userId/labels', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const userId = parseIdParam(c, 'userId', 'member')
    const { labelIds } = await parseJson(c, SetLabelsSchema)

    await c.var.db.transaction().execute((trx) => setPersonLabels(trx, c.var.actor, { workspaceId, userId, labelIds }))

    return c.body(null, 204)
  })
  .put('/:workspaceId/default-grouping', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const { groupIds } = await parseJson(c, SetDefaultGroupingSchema)

    await c.var.db.transaction().execute((trx) => setDefaultGrouping(trx, c.var.actor, { workspaceId, groupIds }))

    return c.body(null, 204)
  })
  .post('/:workspaceId/support', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')

    const room = await c.var.db
      .transaction()
      .execute((trx) => openSupportConversation(trx, c.var.actor, { workspaceId }))

    return c.json({ room })
  })
  .get('/:workspaceId/members', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')

    return c.json({ members: await listWorkspaceMembers(c.var.db, c.var.actor, { workspaceId }) })
  })
  .get('/:workspaceId/members/:userId/devices', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const userId = parseIdParam(c, 'userId', 'member')

    return c.json(await listMemberDevices(c.var.db, c.var.actor, { workspaceId, userId }))
  })
  .get('/:workspaceId/rooms', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')

    return c.json({ rooms: await listWorkspaceRooms(c.var.db, c.var.actor, { workspaceId }) })
  })
  .get('/:workspaceId/activity', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const query = ActivityQuerySchema.safeParse(c.req.query())
    if (!query.success) throw ValidationError.fromZodError(query.error)

    const events = await listWorkspaceActivity(c.var.db, c.var.actor, { workspaceId, beforeId: query.data.beforeId })
    return c.json({ events })
  })
  .get('/:workspaceId/archive', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const query = ArchiveQuerySchema.safeParse(c.req.query())
    if (!query.success) throw ValidationError.fromZodError(query.error)
    const { roomId, beforeId } = query.data

    return c.json({ entries: await listArchive(c.var.db, c.var.actor, { workspaceId, roomId, beforeId }) })
  })
  .get('/:workspaceId/archive/files/:fileId', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const fileId = parseIdParam(c, 'fileId', 'file')

    const url = await getArchivedFileDownloadUrl(c.var.db, c.var.actor, c.var.storage, { workspaceId, fileId })
    return c.json({ url })
  })
  .put('/:workspaceId/admin-devices', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const { holdAll } = await parseJson(c, z.object({ holdAll: z.boolean() }))

    await c.var.db.transaction().execute((trx) => setAdminsHoldAll(trx, c.var.actor, { workspaceId, holdAll }))

    return c.body(null, 204)
  })
  .put('/:workspaceId/support-enabled', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const { enabled } = await parseJson(c, z.object({ enabled: z.boolean() }))

    await c.var.db.transaction().execute((trx) => setWorkspaceSupport(trx, c.var.actor, { workspaceId, enabled }))

    return c.body(null, 204)
  })
  .put('/:workspaceId/support-pushes/:userId', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const userId = parseIdParam(c, 'userId', 'admin')
    const { on } = await parseJson(c, z.object({ on: z.boolean() }))

    await c.var.db.transaction().execute((trx) => setSupportPushes(trx, c.var.actor, { workspaceId, userId, on }))

    return c.body(null, 204)
  })
  .put('/:workspaceId/quiet-hours', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const { start, end } = await parseJson(c, QuietHoursSchema)

    await c.var.db.transaction().execute((trx) => setWorkspaceQuietHours(trx, c.var.actor, { workspaceId, start, end }))

    return c.body(null, 204)
  })
  .post('/:workspaceId/members/bulk', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const { preview, ...input } = await parseJson(c, BulkChangeSchema)
    const change = { workspaceId, ...input, userIds: [...new Set(input.userIds)] }

    if (preview) {
      const { people } = await checkBulkChange(c.var.db, c.var.actor, change)
      return c.json({ people })
    }
    const people = await c.var.db.transaction().execute((trx) => startBulkChange(trx, c.var.actor, change))
    return c.json({ people }, 202)
  })
  .get('/:workspaceId/members.csv', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')

    const csv = await exportMembersCsv(c.var.db, c.var.actor, { workspaceId })
    return c.body(csv, 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="members.csv"',
    })
  })
  .post('/:workspaceId/imports/preview', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const { csv } = await parseJson(c, MemberCsvSchema)

    const { rows } = await prepareMemberImport(c.var.db, c.var.actor, { workspaceId, csv })
    return c.json({ rows })
  })
  .post('/:workspaceId/imports', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const { csv } = await parseJson(c, MemberCsvSchema)

    const memberImport = await c.var.db
      .transaction()
      .execute((trx) => startMemberImport(trx, c.var.actor, { workspaceId, csv }))
    return c.json({ import: { id: memberImport.id } }, 202)
  })
  .get('/:workspaceId/imports', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')

    return c.json({ imports: await listMemberImports(c.var.db, c.var.actor, { workspaceId }) })
  })
  .get('/:workspaceId/imports/:importId', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
    const importId = parseIdParam(c, 'importId', 'import')

    return c.json({ import: await readMemberImport(c.var.db, c.var.actor, { workspaceId, importId }) })
  })
  .get('/:workspaceId/roles', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')

    return c.json({ roles: await listWorkspaceRoles(c.var.db, c.var.actor, { workspaceId }) })
  })
  .get('/:workspaceId/invites', async (c) => {
    const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')

    return c.json({ invites: await listWorkspaceInvites(c.var.db, c.var.actor, { workspaceId }) })
  })

export default workspaces
