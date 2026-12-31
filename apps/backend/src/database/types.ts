import type { DevicePlatform, DeviceProblemKind } from '@jalwa/shared/devices'
import type { DigestFrequency, NotificationLevel, RoomSort, SavedSort, TaskSort } from '@jalwa/shared/preferences'
import type {
  BuiltInRole,
  MemberStatus,
  OrganisationRole,
  RoleReach,
  RoomRole,
  WorkspaceRole,
} from '@jalwa/shared/roles'
import type { AttachmentKind, MessageRevisionReason, RoomEventType } from '@jalwa/shared/messages'
import type { RoomAudience, RoomKind, RoomMemberSource, RoomPostPermission } from '@jalwa/shared/rooms'
import type { LabelAppliesTo, LabelAudience, LabelSelection, ViewSharedWith } from '@jalwa/shared/labels'
import type { TodoReviewVerdict } from '@jalwa/shared/todos'
import type { ColumnType, Generated, Insertable, Selectable } from 'kysely'

// Table types for both schemas. `app` holds what never reaches a device, and `sync` holds what PowerSync replicates.

type CreatedAt = ColumnType<Date, Date | undefined, never>
type UpdatedAt = ColumnType<Date, Date | undefined, Date>

export type UserTable = {
  id: Generated<string>

  email: string | null
  // A managed account's address for the email of unread messages only; it still signs in with its username
  digest_email: string | null
  name: string | null
  preferred_name: string | null
  title: string | null

  created_at: CreatedAt
  updated_at: UpdatedAt
  deleted_at: Date | null
  first_signed_in_at: Date | null
  // Set when they ask to delete it, and cleared if they keep it; the account goes once it passes
  deletion_due_at: Date | null
}

// One per install of the app. Never synced.
export type DeviceTable = {
  id: string
  user_id: string
  session_id: string
  install_id: string

  platform: DevicePlatform
  app_version: string
  // An IANA name such as Europe/London. Quiet hours are kept in it.
  time_zone: string
  notifications_allowed: boolean
  push_token: string | null
  // How long the first sync took on this install, and how big its database is now, as the app reports them
  first_sync_ms: number | null
  database_bytes: ColumnType<string | null, number | null | undefined, number | null>

  created_at: CreatedAt
  last_seen_at: Generated<Date>
}

// What went wrong on a phone, as it reports it. The newest few are kept for each device.
export type DeviceProblemTable = {
  id: Generated<string>
  device_id: string

  kind: DeviceProblemKind
  message: string
  app_version: string

  occurred_at: Date
  created_at: CreatedAt
}

export type SessionTable = {
  id: Generated<string>
  user_id: string

  token_hash: string
  // A passcode set from the web, and the proof of the last unlock, which every request must then carry
  passcode_hash: string | null
  unlock_proof_hash: string | null

  created_at: CreatedAt
  last_used_at: Generated<Date>
  revoked_at: Date | null
  // Kept to the nearest minute, as last_used_at is. The proof ends after UNLOCK_LASTS_MS unused
  unlock_proof_used_at: Date | null
}

export type SignInCodePurpose = 'sign_in' | 'change_email' | 'delete_account' | 'digest_email'

export type SignInCodeTable = {
  id: Generated<string>

  email: string
  code_hash: string
  // What it was sent for, which is the only thing it can be used for
  purpose: Generated<SignInCodePurpose>

  created_at: CreatedAt
  expires_at: Date
  used_at: Date | null
}

export type RateLimitTable = {
  key: string
  window_started_at: Date
  count: number
}

export type OrganisationTable = {
  id: Generated<string>

  name: string
  // Typed with a username on the sign-in screen for managed accounts, so a username only has to be unique within it
  handle: string

  read_only_at: Date | null
  // Another system's id for it, such as the hosted service's billing subscription, so provisioning it twice makes one
  external_id: string | null
  // How long the archive keeps what edited, deleted and removed messages said, and their files
  archive_retention_days: Generated<number>

  created_at: CreatedAt
  updated_at: UpdatedAt
  deleted_at: Date | null
}

export type OrganisationMemberTable = {
  id: Generated<string>
  organisation_id: string
  user_id: string

  role: OrganisationRole
  managed: Generated<boolean>
  username: string | null
  status: Generated<MemberStatus>
  // A copy of the organisation's read_only_at, so the app can say why it cannot write
  organisation_read_only_at: Date | null

  created_at: CreatedAt
  updated_at: UpdatedAt
}

export type WorkspaceTable = {
  id: Generated<string>
  organisation_id: string

  name: string
  time_zone: string
  // Up to three label group ids the room list is grouped by, in order
  default_grouping: ColumnType<string[], string | undefined, string>
  // As HH:MM in the workspace's time zone. Nothing but @important pushes to its members then.
  quiet_hours_start: string | null
  quiet_hours_end: string | null
  // Off when admins' devices hold only the rooms they joined and opened, with a summary of the rest
  admins_hold_all: Generated<boolean>
  // Whether members can start a conversation with the admins
  support_enabled: Generated<boolean>

  created_at: CreatedAt
  updated_at: UpdatedAt
  deleted_at: Date | null
}

// A workspace role of an organisation, which its owners may change. See packages/shared/src/permissions.
export type RoleTable = {
  id: Generated<string>
  organisation_id: string

  built_in: BuiltInRole | null
  name: string
  actions: string[]
  reach: Generated<RoleReach>

  created_at: CreatedAt
  updated_at: UpdatedAt
  deleted_at: Date | null
}

export type WorkspaceMemberTable = {
  id: Generated<string>
  workspace_id: string
  organisation_id: string
  user_id: string

  role_id: string
  // The role's actions and reach, copied on by projectWorkspaceRoles, so checks and projections read them from here
  role_actions: ColumnType<string[], string | undefined, string>
  role_reach: Generated<RoleReach>
  // Kept in step with role_id for app versions from before roles were rows: admin when the role reads every room
  role: WorkspaceRole
  // Owners are admins of every workspace through rows flagged with this
  via_ownership: Generated<boolean>
  linked_to_user_id: string | null
  // Set for a guest
  expires_at: Date | null
  // The workspace's default grouping, copied on so it reaches the person
  default_grouping: ColumnType<string[], string | undefined, string>
  // The workspace's, copied on, so the apps know whether Message the admins is on
  support_enabled: Generated<boolean>

  created_at: CreatedAt
  updated_at: UpdatedAt
}

// One row per person per workspace they run, owners included. What the admin streams are keyed by.
export type AdminWorkspaceTable = {
  id: Generated<string>
  user_id: string
  workspace_id: string
  organisation_id: string

  holds_all: Generated<boolean>
  // The name they go by, for everyone in the workspace to mention them in a support conversation
  name: string | null
}

export type AuditEventTable = {
  id: Generated<string>
  organisation_id: string | null
  workspace_id: string | null
  // Null when the backend acted on its own, such as a job
  actor_user_id: string | null

  action: string
  subject_type: string
  subject_id: string
  details: ColumnType<Record<string, unknown>, string | undefined, never>

  created_at: CreatedAt
}

export type RoomTable = {
  id: Generated<string>
  organisation_id: string
  workspace_id: string

  kind: RoomKind
  name: string
  description: string | null
  post_permission: RoomPostPermission
  audience: RoomAudience
  allow_forwarding: Generated<boolean>
  // Only for a room where only admins post: members' rows then reach only the room's admins
  members_hidden: Generated<boolean>
  // The seq of the newest message or room event. Posting takes the next one under a lock on this row.
  last_seq: Generated<number>
  // The history period new messages go in. Empty until someone is first added from when they join.
  current_period_id: string | null
  // For a support conversation, the person it is with
  support_user_id: string | null
  // How long each message stays before it is archived and removed. Empty keeps messages.
  auto_delete_hours: number | null
  // When the whole room deletes itself
  delete_at: Date | null
  created_by_user_id: string | null

  created_at: CreatedAt
  updated_at: UpdatedAt
  deleted_at: Date | null
}

// Why each person is in each room. Written only by grantRoomAccess and revokeRoomAccess.
export type RoomMemberSourceTable = {
  id: Generated<string>
  room_id: string
  user_id: string

  source: RoomMemberSource
  role: Generated<RoomRole>
  // For a linked source, the linked account that brings this main account into the room
  linked_user_id: string | null
  // The period this source gives the room from. Empty for a source that gives it in full.
  from_period_id: string | null
  // For a label source, the label that brings the person into the room
  label_id: string | null
  created_by_user_id: string | null

  created_at: CreatedAt
}

// A person in a room, worked out from their sources. Rows for people who left stay, so old messages keep a name.
export type RoomMemberTable = {
  id: Generated<string>
  room_id: string
  workspace_id: string
  room_period_id: string | null
  user_id: string

  role: RoomRole
  // Whether the person reads every room of the workspace, so the app can show they run it
  runs_workspace: Generated<boolean>
  name: string | null
  title: string | null
  // Labels for everyone that show beside the person's name, in order
  label_ids: ColumnType<string[], string | undefined, string>
  // Whether they have ever signed in, so a read list can grey out who never has
  has_signed_in: Generated<boolean>
  // In a room that hides its members, everyone but its admins: the row then reaches only the room's admins and its own person
  hidden_from_members: Generated<boolean>

  joined_at: Generated<Date>
  left_at: Date | null
}

// One row per person per room they read in full. What room content is keyed by for most people.
export type RoomReaderTable = {
  id: Generated<string>
  room_id: string
  user_id: string

  sees_receipts: Generated<boolean>
  // False for a plain member of a room that hides its members, who then gets none of the rows that name them
  sees_members: Generated<boolean>
}

// A person's own room list entry, with the room's details copied on
export type RoomPeriodTable = {
  id: Generated<string>
  room_id: string

  // The seq the room had reached when the period started, plus one
  start_seq: number

  started_at: Generated<Date>
}

// One row per person per period they can read, for someone who reads a room from when they joined
export type MemberPeriodTable = {
  id: Generated<string>
  room_id: string
  room_period_id: string
  user_id: string

  sees_receipts: Generated<boolean>
  // False for a plain member of a room that hides its members, who then gets none of the rows that name them
  sees_members: Generated<boolean>
}

export type UserRoomTable = {
  id: Generated<string>
  user_id: string
  room_id: string
  workspace_id: string
  organisation_id: string

  kind: RoomKind
  name: string
  description: string | null
  post_permission: RoomPostPermission
  audience: RoomAudience
  allow_forwarding: Generated<boolean>
  members_hidden: Generated<boolean>
  auto_delete_hours: number | null
  delete_at: Date | null
  joined: boolean
  // The room's labels this person may see: labels for everyone, and for admins those for admins only too
  label_ids: ColumnType<string[], string | undefined, string>

  // The room's, copied once, as they never change
  created_at: Date
  created_by_user_id: string | null
}

export type InviteTable = {
  id: Generated<string>
  organisation_id: string
  workspace_id: string

  email: string
  // Null on an invite the version from before roles were given wrote, which gives the built-in role names
  role_id: string | null
  // Kept in step for that version: admin for a role that reads every room
  role: WorkspaceRole
  // Makes the person a guest, who leaves the workspace at this time
  member_expires_at: Date | null
  invited_by_user_id: string
  rooms_from_joining: Generated<boolean>

  created_at: CreatedAt
  expires_at: Date
  accepted_at: Date | null
  accepted_by_user_id: string | null
  revoked_at: Date | null
}

export type InviteRoomTable = {
  invite_id: string
  room_id: string
}

export type InviteLabelTable = {
  invite_id: string
  label_id: string
}

export type PasswordCredentialTable = {
  user_id: string

  password_hash: string
  // Set from a sign-in slip, so the person chooses their own when they first sign in
  must_change: Generated<boolean>

  created_at: CreatedAt
  updated_at: UpdatedAt
}

// Written by the device through an upload, or by an HTTP route. The backend sets seq, week and created_at.
export type MessageTable = {
  id: string
  room_id: string
  workspace_id: string
  // The history period it belongs to, set by the backend. Empty until the room has periods.
  room_period_id: string | null
  // In a task's private thread: whose thread it is, and who sent the task. Empty everywhere else.
  thread_user_id: string | null
  todo_sender_id: string | null

  seq: number
  week: string
  author_user_id: string
  content: string
  reply_to_message_id: string | null
  thread_id: string | null

  // When the device says it was written, counted as no later than when the backend received it
  client_created_at: Date
  created_at: CreatedAt
  edited_at: Date | null
  deleted_at: Date | null
  deleted_by_user_id: string | null
  // When auto-delete archives and removes it
  expires_at: Date | null
}

export type RoomEventTable = {
  id: Generated<string>
  room_id: string
  workspace_id: string
  room_period_id: string | null

  seq: number
  week: string
  type: RoomEventType
  user_id: string

  created_at: CreatedAt
}

// What edited, deleted and expired messages said, for admins. Never synced.
export type MessageRevisionTable = {
  id: Generated<string>
  message_id: string
  room_id: string

  author_user_id: string
  content: string
  reason: MessageRevisionReason
  revised_by_user_id: string | null
  stored_file_ids: Generated<string[]>

  created_at: CreatedAt
}

// One row of a member import, with the ids its labels and rooms were resolved to
export type MemberImportRow = {
  line: number
  name: string
  email: string | null
  username: string | null
  role: WorkspaceRole
  // Left out by the version from before roles were given, which gives the built-in role names
  roleId?: string
  memberExpiresAt: string | null
  labelIds: string[]
  roomIds: string[]
  // A managed account already in another of the organisation's workspaces, added here rather than made anew, from a
  // workspace the admin runs
  existingUserId?: string | null
  fromWorkspaceId?: string | null
  // Who looks after the managed account, linked once it is in
  lookedAfterByUserId?: string | null
}

export type MemberImportResult =
  | {
      line: number
      ok: true
      userId?: string
      // Added from another workspace, so no new slip
      isExisting?: boolean
      inviteId?: string
      slip?: { organisation: string; username: string; password: string } | null
    }
  | { line: number; ok: false; code: string; message: string }

export type MemberImportTable = {
  id: Generated<string>
  organisation_id: string
  workspace_id: string
  created_by_user_id: string
  rows: ColumnType<MemberImportRow[], string, string>
  // One per row done so far, in order
  results: ColumnType<MemberImportResult[], string | undefined, string>
  created_at: CreatedAt
  finished_at: Date | null
  slips_read_at: Date | null
}

// An admin opening a room they have not joined, in a workspace that limits what admins hold
export type RoomOpenedTable = {
  user_id: string
  room_id: string
  last_opened_at: Generated<Date>
}

// An admin of a workspace who gets no pushes about its support conversations
export type SupportPushOffTable = {
  workspace_id: string
  user_id: string

  created_at: CreatedAt
}

// When each person's last daily digest went out
export type DigestSentTable = {
  user_id: string
  sent_at: Generated<Date>
}

// Who each message mentions, for pushes and reminders. Never synced.
export type MentionTable = {
  id: Generated<string>
  message_id: string
  room_id: string
  // Empty for everyone who can read the message
  user_id: string | null
  important: Generated<boolean>

  created_at: CreatedAt
}

export type BlockedWordListTable = {
  organisation_id: string

  words: string[]
  updated_by_user_id: string | null

  updated_at: UpdatedAt
}

export type MessageReactionTable = {
  id: string
  message_id: string
  room_id: string
  workspace_id: string
  room_period_id: string | null
  thread_user_id: string | null
  todo_sender_id: string | null

  week: string
  user_id: string
  emoji: string

  // The device's time, counted as no later than when the backend received it. The later reaction wins.
  reacted_at: Date
}

export type FileUploadTable = {
  id: string
  organisation_id: string
  user_id: string

  content_type: string
  declared_size_bytes: number

  created_at: CreatedAt
}

export type StoredFileTable = {
  id: string
  organisation_id: string
  uploaded_by_user_id: string

  storage_key: string
  content_type: string
  // Read from storage when the upload is confirmed, never taken from the device
  size_bytes: number

  created_at: CreatedAt
  // When the file left storage
  deleted_at: Date | null
}

export type AttachmentTable = {
  id: string
  message_id: string
  room_id: string
  workspace_id: string
  room_period_id: string | null
  thread_user_id: string | null
  todo_sender_id: string | null

  week: string
  stored_file_id: string
  position: number
  kind: AttachmentKind
  name: string
  content_type: string
  size_bytes: number
  width: number | null
  height: number | null
  duration_ms: number | null
  thumbhash: string | null
  waveform: number[] | null

  created_at: CreatedAt
}

export type PollOption = {
  id: string
  text: string
}

export type TodoTable = {
  id: string
  message_id: string
  room_id: string
  workspace_id: string
  room_period_id: string | null

  week: string
  sender_user_id: string
  // The people it asks by name, or empty to ask everyone in the room
  chosen_user_ids: ColumnType<string[] | null, string | null, string | null>
  due_at: Date | null
  needs_hand_in: Generated<boolean>
  closed_at: Date | null
  closed_by_user_id: string | null

  created_at: CreatedAt
}

// Who an open task asks: only people who can read its message. Written by projectTodoRecipients.
export type TodoRecipientTable = {
  id: Generated<string>
  todo_id: string
  room_id: string
  workspace_id: string
  room_period_id: string | null

  week: string
  user_id: string
}

// Someone saying they have done a task, private to their thread
export type TodoResponseTable = {
  id: string
  todo_id: string
  room_id: string
  workspace_id: string

  week: string
  thread_user_id: string
  todo_sender_id: string
  responded_by_user_id: string

  submitted_at: Date
}

// What the sender or an admin made of a response, private to the thread it is about
export type TodoReviewTable = {
  id: string
  todo_id: string
  room_id: string
  workspace_id: string

  week: string
  thread_user_id: string
  todo_sender_id: string
  reviewed_by_user_id: string
  verdict: TodoReviewVerdict

  reviewed_at: Date
}

// One per person per workspace for their own task threads, and one per linked account for its main account
export type ThreadReaderTable = {
  id: Generated<string>
  user_id: string
  thread_user_id: string
  workspace_id: string
}

// One per person per room they have sent a task in, while they are a member and do not run the workspace
export type TaskSenderRoomTable = {
  id: Generated<string>
  user_id: string
  room_id: string
  workspace_id: string
}

// One per room admin per room, for room admins who do not run the workspace
export type AdminRoomTable = {
  id: Generated<string>
  user_id: string
  room_id: string
  workspace_id: string
}

export type LabelGroupTable = {
  id: Generated<string>
  organisation_id: string
  // Empty for a group of the whole organisation
  workspace_id: string | null

  applies_to: LabelAppliesTo
  name: string
  selection: LabelSelection
  position: Generated<number>

  created_at: CreatedAt
  archived_at: Date | null
}

export type LabelTable = {
  id: Generated<string>
  organisation_id: string
  // Empty for a label of the whole organisation
  workspace_id: string | null
  // Empty for a label that stands alone
  group_id: string | null

  applies_to: LabelAppliesTo
  name: string
  color: string | null
  audience: LabelAudience
  position: Generated<number>

  created_at: CreatedAt
  archived_at: Date | null
}

export type PersonLabelSettingTable = {
  label_id: string

  shown_beside_name: Generated<boolean>
}

export type RoomLabelTable = {
  room_id: string
  label_id: string
}

export type PersonLabelTable = {
  organisation_id: string
  user_id: string
  label_id: string

  created_at: CreatedAt
}

export type RoomPersonLabelTable = {
  room_id: string
  label_id: string

  // Whether people who get the label read the room from when they get it, or in full
  from_joining: Generated<boolean>
  created_by_user_id: string | null

  created_at: CreatedAt
}

export type AdminPersonLabelTable = {
  id: Generated<string>
  workspace_id: string
  user_id: string
  label_id: string
}

export type ViewTable = {
  id: string
  organisation_id: string
  workspace_id: string | null
  owner_user_id: string

  shared_with: ViewSharedWith
  name: string
  filter: ColumnType<unknown, string, string>
  group_by: ColumnType<unknown, string, string>
  sort: ColumnType<unknown, string, string>

  created_at: CreatedAt
  updated_at: UpdatedAt
}

// A message its author wrote to go out later, with its text already censored. Posted with the same id at send_at.
export type ScheduledMessageTable = {
  id: string
  room_id: string
  workspace_id: string
  user_id: string

  content: string
  reply_to_message_id: string | null
  thread_id: string | null
  send_at: Date

  created_at: CreatedAt
  updated_at: UpdatedAt
}

// One row per support conversation, for the admins' inbox. Waiting while the person spoke last.
export type SupportConversationTable = {
  id: Generated<string>
  room_id: string
  workspace_id: string
  user_id: string

  last_message_at: Date | null
  waiting: Generated<boolean>
}

// A report about an admin's message, read by the organisation's owners over HTTP
export type ContentReportTable = {
  id: Generated<string>
  organisation_id: string
  workspace_id: string
  room_id: string
  message_id: string
  reported_user_id: string
  reporter_user_id: string

  // What the message said when it was reported, never censored again
  content: string
  note: string | null

  created_at: CreatedAt
}

// A person's own account details, projected to them alone
export type UserProfileTable = {
  id: string
  user_id: string

  name: string | null
  preferred_name: string | null
  title: string | null
  email: string | null
}

// An invite someone can accept, projected to them once they have an account
export type PendingInviteTable = {
  id: string
  user_id: string
  organisation_id: string
  workspace_id: string

  organisation_name: string
  workspace_name: string
  role: WorkspaceRole
  // Null on a row written by the version from before roles were given
  role_name: string | null
  member_expires_at: Date | null

  expires_at: Date
}

// A room's newest message, for an admin's room list once a workspace limits what admins hold. Not filled yet.
export type RoomSummaryTable = {
  id: Generated<string>
  room_id: string
  workspace_id: string

  last_message_id: string | null
  last_seq: Generated<number>
  last_author_user_id: string | null
  last_content: string | null
  last_message_at: Date | null
}

export type CalendarEventTable = {
  id: string
  message_id: string
  room_id: string
  workspace_id: string
  room_period_id: string | null

  week: string
  author_user_id: string
  title: string
  location: string | null
  starts_at: Date
  ends_at: Date | null
  // Minutes before it starts, each a reminder, from EVENT_REMINDER_MINUTES
  reminder_minutes: ColumnType<number[], string, string>
  // The reminders reach everyone in the room, past a mute, as @important does. Else only those its messages notify
  reminds_everyone: Generated<boolean>
  cancelled_at: Date | null

  created_at: CreatedAt
  updated_at: Generated<Date>
}

export type PollTable = {
  id: string
  message_id: string
  room_id: string
  workspace_id: string
  room_period_id: string | null

  week: string
  question: string
  options: ColumnType<PollOption[], string, string>
  allows_multiple: Generated<boolean>
  // Whether it asks people to vote, as a task asks them to do something, and whom: chosen people, or null for everyone
  asks_votes: Generated<boolean>
  chosen_user_ids: ColumnType<string[] | null, string | null, string | null>
  // When the poll is set to close by itself
  closes_at: Date | null
  // When someone closed it
  closed_at: Date | null
  closed_by_user_id: string | null

  created_at: CreatedAt
}

// Who an open poll asks to vote: only people who can read its message. Written by projectPollRecipients.
export type PollRecipientTable = {
  id: Generated<string>
  poll_id: string
  room_id: string
  workspace_id: string
  room_period_id: string | null

  week: string
  user_id: string
}

export type PollVoteTable = {
  id: string
  poll_id: string
  room_id: string
  workspace_id: string
  room_period_id: string | null

  week: string
  user_id: string
  option_ids: ColumnType<string[], string, string>
  // The device's time, capped at when the backend received it. The later vote wins.
  voted_at: Date
}

// Someone who acknowledged an @important message
export type MessageAcknowledgementTable = {
  id: string
  message_id: string
  room_id: string
  workspace_id: string
  room_period_id: string | null
  week: string

  user_id: string

  acknowledged_at: Date
}

export type MessagePinTable = {
  id: string
  message_id: string
  room_id: string
  workspace_id: string
  room_period_id: string | null

  week: string
  pinned_by_user_id: string

  pinned_at: Generated<Date>
}

export type ReadCursorTable = {
  id: string
  user_id: string
  room_id: string
  // Null for the room itself
  thread_id: string | null
  // In a task's private thread, whose it is
  thread_user_id: string | null

  read_seq: Generated<number>
  received_seq: Generated<number>

  updated_at: Generated<Date>
}

export type RoomReceiptTable = {
  id: Generated<string>
  room_id: string
  workspace_id: string
  user_id: string

  read_seq: number
  received_seq: number
}

// A person's own settings for a room. The later write wins, by the device's time capped at when it arrived.
export type RoomPreferenceTable = {
  id: string
  user_id: string
  room_id: string

  pinned: Generated<boolean>
  // Null follows the person's default
  notification_level: NotificationLevel | null
  muted_until: Date | null
  hidden: Generated<boolean>
  marked_unread: Generated<boolean>
  // While marked unread from one message, its seq, so the room opens there
  unread_from_seq: number | null

  updated_at: Date
}

export type UserPreferenceTable = {
  id: string
  user_id: string

  default_notification_level: Generated<NotificationLevel>
  digest: Generated<DigestFrequency>
  // Local times as HH:MM in the person's time zone
  quiet_hours_start: string | null
  quiet_hours_end: string | null
  language: string | null
  // Null uses the default quick row from the backend's config
  quick_reactions: ColumnType<string[] | null, string | null, string | null>
  // The person's own room list grouping and the labels they keep as chips. Null uses the workspace's.
  grouping_group_ids: ColumnType<string[] | null, string | null, string | null>
  chip_label_ids: ColumnType<string[] | null, string | null, string | null>
  // How the person orders each list. Null is the first order of each
  room_sort: RoomSort | null
  saved_sort: SavedSort | null
  task_sort: TaskSort | null

  updated_at: Date
}

export type SavedMessageTable = {
  id: string
  user_id: string
  message_id: string
  room_id: string

  remind_at: Date | null
  completed_at: Date | null
  saved_at: Date
}

export type HiddenPersonTable = {
  id: string
  user_id: string
  hidden_user_id: string

  created_at: CreatedAt
}

// A voice note replying to someone, until they play it
export type UnheardVoiceNoteTable = {
  id: string
  user_id: string
  message_id: string
  room_id: string

  created_at: CreatedAt
}

export type MessageForwardTable = {
  id: string
  // The forwarded copy
  message_id: string
  room_id: string
  workspace_id: string
  room_period_id: string | null

  week: string
  original_message_id: string
  original_room_id: string
  original_author_user_id: string
  original_author_name: string | null
  original_created_at: Date
}

// urgent for what a person waits for, bulk for imports and reconciles, maintenance for long work such as the repair
export type JobLane = 'urgent' | 'bulk' | 'maintenance'

export type JobTable = {
  id: Generated<string>

  // Which file in src/jobs/kinds runs it
  kind: string
  // urgent for anything a person waits for, bulk for imports, reconciles and repairs
  lane: JobLane
  payload: ColumnType<unknown, string, string>
  key: string | null

  due_at: Generated<Date>
  attempts: Generated<number>
  max_attempts: number
  // The lease. A worker that dies leaves the job to run again once it passes.
  locked_until: Date | null
  failed_at: Date | null
  last_error: string | null

  created_at: CreatedAt
}

export type WriteRejectionTable = {
  id: Generated<string>
  user_id: string
  client_id: string
  transaction_id: number | null

  table_name: string
  row_id: string
  operation: string
  reason_code: string
  // A sentence the app can show
  reason: string
  // What the device sent, so the person can copy it or try again
  content: ColumnType<Record<string, unknown> | null, string | null, never>

  created_at: CreatedAt
}

export type UploadFailureTable = {
  client_id: string
  transaction_id: number
  user_id: string

  attempts: number
  first_failed_at: Date
  last_failed_at: Date
  last_error: string
}

export enum AppUpdateKind {
  update = 'update',
  rollback = 'rollback',
}

// An over-the-air update of the app, or a rollback to the code a build came with. `body` is the manifest or directive
// exactly as it was signed, and `signature` the expo-signature header that goes with it.
export type AppUpdateTable = {
  id: string
  channel: string
  platform: DevicePlatform
  runtime_version: string

  kind: AppUpdateKind
  body: string
  signature: string

  created_at: CreatedAt
}

// A runtime version that has asked for updates on a channel
export type AppUpdateRuntimeTable = {
  channel: string
  platform: DevicePlatform
  runtime_version: string

  created_at: CreatedAt
}

export type Database = {
  'app.user': UserTable
  'app.session': SessionTable
  'app.sign_in_code': SignInCodeTable
  'app.rate_limit': RateLimitTable
  'app.organisation': OrganisationTable
  'app.role': RoleTable
  'sync.organisation_member': OrganisationMemberTable
  'app.workspace': WorkspaceTable
  'sync.workspace_member': WorkspaceMemberTable
  'sync.admin_workspace': AdminWorkspaceTable
  'app.audit_event': AuditEventTable
  'app.room': RoomTable
  'app.room_member_source': RoomMemberSourceTable
  'sync.room_member': RoomMemberTable
  'sync.room_reader': RoomReaderTable
  'app.room_period': RoomPeriodTable
  'sync.member_period': MemberPeriodTable
  'sync.user_room': UserRoomTable
  'app.invite': InviteTable
  'app.invite_room': InviteRoomTable
  'app.invite_label': InviteLabelTable
  'app.password_credential': PasswordCredentialTable
  'sync.message': MessageTable
  'sync.room_event': RoomEventTable
  'app.message_revision': MessageRevisionTable
  'app.mention': MentionTable
  'app.device': DeviceTable
  'app.device_problem': DeviceProblemTable
  'app.app_update': AppUpdateTable
  'app.app_update_runtime': AppUpdateRuntimeTable
  'app.digest_sent': DigestSentTable
  'app.member_import': MemberImportTable
  'app.room_opened': RoomOpenedTable
  'app.blocked_word_list': BlockedWordListTable
  'sync.message_reaction': MessageReactionTable
  'app.file_upload': FileUploadTable
  'app.stored_file': StoredFileTable
  'sync.attachment': AttachmentTable
  'sync.poll': PollTable
  'sync.calendar_event': CalendarEventTable
  'sync.user_profile': UserProfileTable
  'sync.pending_invite': PendingInviteTable
  'sync.room_summary': RoomSummaryTable
  'sync.support_conversation': SupportConversationTable
  'app.support_push_off': SupportPushOffTable
  'app.content_report': ContentReportTable
  'sync.scheduled_message': ScheduledMessageTable
  'sync.label_group': LabelGroupTable
  'sync.label': LabelTable
  'app.person_label_setting': PersonLabelSettingTable
  'app.room_label': RoomLabelTable
  'app.person_label': PersonLabelTable
  'app.room_person_label': RoomPersonLabelTable
  'sync.admin_person_label': AdminPersonLabelTable
  'sync.view': ViewTable
  'sync.todo': TodoTable
  'sync.todo_recipient': TodoRecipientTable
  'sync.todo_response': TodoResponseTable
  'sync.todo_review': TodoReviewTable
  'sync.thread_reader': ThreadReaderTable
  'sync.task_sender_room': TaskSenderRoomTable
  'sync.admin_room': AdminRoomTable
  'sync.poll_vote': PollVoteTable
  'sync.poll_recipient': PollRecipientTable
  'sync.message_pin': MessagePinTable
  'sync.message_acknowledgement': MessageAcknowledgementTable
  'sync.read_cursor': ReadCursorTable
  'sync.room_receipt': RoomReceiptTable
  'sync.room_preference': RoomPreferenceTable
  'sync.user_preference': UserPreferenceTable
  'sync.saved_message': SavedMessageTable
  'sync.hidden_person': HiddenPersonTable
  'sync.unheard_voice_note': UnheardVoiceNoteTable
  'sync.message_forward': MessageForwardTable
  'app.job': JobTable
  'sync.write_rejection': WriteRejectionTable
  'app.upload_failure': UploadFailureTable
}

export type User = Selectable<UserTable>
export type NewUser = Insertable<UserTable>
export type Session = Selectable<SessionTable>
export type Organisation = Selectable<OrganisationTable>
export type OrganisationMember = Selectable<OrganisationMemberTable>
export type Workspace = Selectable<WorkspaceTable>
export type WorkspaceMember = Selectable<WorkspaceMemberTable>
export type Room = Selectable<RoomTable>
export type RoomPeriod = Selectable<RoomPeriodTable>
export type Invite = Selectable<InviteTable>
export type Message = Selectable<MessageTable>
export type Todo = Selectable<TodoTable>
export type Label = Selectable<LabelTable>
