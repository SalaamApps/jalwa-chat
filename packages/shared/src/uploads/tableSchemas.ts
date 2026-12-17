import { z } from 'zod'

import { EVENT_REMINDER_MINUTES } from '../calendarEvents.ts'
import {
  EVENT_LOCATION_MAX_LENGTH,
  EVENT_REMINDERS_MAX,
  EVENT_TITLE_MAX_LENGTH,
  MESSAGE_CONTENT_MAX_LENGTH,
  POLL_OPTION_MAX_LENGTH,
  POLL_OPTIONS_MAX,
  POLL_QUESTION_MAX_LENGTH,
  QUICK_REACTIONS_MAX,
  TODO_CHOSEN_PEOPLE_MAX,
  CHIP_LABELS_MAX,
  GROUPING_GROUPS_MAX,
  WAVEFORM_PEAKS_MAX,
} from '../limits.ts'
import { AttachmentKind } from '../messages.ts'
import { DigestFrequency, NotificationLevel, RoomSort, SavedSort, TaskSort } from '../preferences.ts'
import { TodoReviewVerdict } from '../todos.ts'

// What each table's uploads may carry, in the columns' own names. Columns the backend sets, such as seq, week and
// workspace_id, are left out and ignored if a device sends them.

const Id = z.uuid()
// A time of day as HH:MM, 00:00 to 23:59
export const LocalTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const Time = z.coerce.date()

// A ThumbHash in base64, which the device works out before uploading, shown while a photo or video loads. It is only
// for looks, so only its shape is checked.
export const ThumbhashSchema = z
  .string()
  .max(48)
  .regex(/^[A-Za-z0-9+/]+={0,2}$/)
export const WaveformSchema = z.array(z.number().int().min(0).max(255)).min(1).max(WAVEFORM_PEAKS_MAX)

export const MessagePutSchema = z.object({
  room_id: Id,
  content: z.string().max(MESSAGE_CONTENT_MAX_LENGTH),
  reply_to_message_id: Id.nullable().optional(),
  thread_id: Id.nullable().optional(),
  // In a task's thread, whose private thread the reply is in
  thread_user_id: Id.nullable().optional(),
  client_created_at: Time,
})

export const MessagePatchSchema = z.object({
  content: z.string().max(MESSAGE_CONTENT_MAX_LENGTH).optional(),
  edited_at: Time.nullable().optional(),
  // Not a column: the edited_at of the version the device changed
  edit_base_at: Time.nullable().optional(),
  deleted_at: Time.nullable().optional(),
})

export const AttachmentPutSchema = z.object({
  message_id: Id,
  stored_file_id: Id,
  position: z.number().int().nonnegative(),
  kind: z.enum(AttachmentKind),
  name: z.string().trim().min(1).max(255),
  width: z.number().int().positive().nullable().optional(),
  height: z.number().int().positive().nullable().optional(),
  duration_ms: z.number().int().nonnegative().nullable().optional(),
  thumbhash: ThumbhashSchema.nullable().optional(),
  waveform: WaveformSchema.nullable().optional(),
})

export const MessageReactionPutSchema = z.object({
  message_id: Id,
  emoji: z.string().min(1).max(32),
  reacted_at: Time,
})

export const MessageAcknowledgementPutSchema = z.object({
  message_id: Id,
  acknowledged_at: Time,
})

export const PollPutSchema = z.object({
  message_id: Id,
  question: z.string().trim().min(1).max(POLL_QUESTION_MAX_LENGTH),
  options: z
    .array(z.object({ id: z.string().min(1).max(36), text: z.string().trim().min(1).max(POLL_OPTION_MAX_LENGTH) }))
    .max(POLL_OPTIONS_MAX),
  allows_multiple: z.boolean().default(false),
  closes_at: Time.nullable().optional(),
  // Asks people to vote, as a task asks them to do something: the people named, or everyone in the room when left out
  asks_votes: z.boolean().default(false),
  chosen_user_ids: z.array(Id).min(1).max(TODO_CHOSEN_PEOPLE_MAX).nullable().optional(),
})

export const PollPatchSchema = z.object({
  closed_at: Time.nullable().optional(),
})

const EventReminderMinutesSchema = z
  .array(z.union(EVENT_REMINDER_MINUTES.map((minutes) => z.literal(minutes))))
  .max(EVENT_REMINDERS_MAX)

export const CalendarEventPutSchema = z.object({
  message_id: Id,
  title: z.string().trim().min(1).max(EVENT_TITLE_MAX_LENGTH),
  location: z.string().trim().max(EVENT_LOCATION_MAX_LENGTH).nullable().optional(),
  starts_at: Time,
  ends_at: Time.nullable().optional(),
  reminder_minutes: EventReminderMinutesSchema,
  reminds_everyone: z.boolean().default(true),
})

// Its author changes or cancels it. Only the fields given change
export const CalendarEventPatchSchema = z.object({
  title: z.string().trim().min(1).max(EVENT_TITLE_MAX_LENGTH).optional(),
  location: z.string().trim().max(EVENT_LOCATION_MAX_LENGTH).nullable().optional(),
  starts_at: Time.optional(),
  ends_at: Time.nullable().optional(),
  reminder_minutes: EventReminderMinutesSchema.optional(),
  reminds_everyone: z.boolean().optional(),
  cancelled_at: Time.nullable().optional(),
})

export const PollVotePutSchema = z.object({
  poll_id: Id,
  option_ids: z.array(z.string().min(1).max(36)).min(1).max(POLL_OPTIONS_MAX),
  voted_at: Time,
})

export const MessagePinPutSchema = z.object({
  message_id: Id,
})

export const ReadCursorPutSchema = z.object({
  room_id: Id,
  thread_id: Id.nullable().optional(),
  thread_user_id: Id.nullable().optional(),
  read_seq: z.number().int().nonnegative(),
  received_seq: z.number().int().nonnegative().optional(),
})

export const RoomPreferencePutSchema = z.object({
  room_id: Id,
  pinned: z.boolean().optional(),
  notification_level: z.enum(NotificationLevel).nullable().optional(),
  muted_until: Time.nullable().optional(),
  hidden: z.boolean().optional(),
  marked_unread: z.boolean().optional(),
  unread_from_seq: z.number().int().positive().nullable().optional(),
  updated_at: Time,
})

export const UserPreferencePutSchema = z.object({
  default_notification_level: z.enum(NotificationLevel).optional(),
  digest: z.enum(DigestFrequency).optional(),
  quiet_hours_start: LocalTimeSchema.nullable().optional(),
  quiet_hours_end: LocalTimeSchema.nullable().optional(),
  language: z.string().min(2).max(35).nullable().optional(),
  quick_reactions: z.array(z.string().min(1).max(32)).max(QUICK_REACTIONS_MAX).nullable().optional(),
  grouping_group_ids: z.array(Id).max(GROUPING_GROUPS_MAX).nullable().optional(),
  chip_label_ids: z.array(Id).max(CHIP_LABELS_MAX).nullable().optional(),
  room_sort: z.enum(RoomSort).nullable().optional(),
  saved_sort: z.enum(SavedSort).nullable().optional(),
  task_sort: z.enum(TaskSort).nullable().optional(),
  updated_at: Time,
})

export const SavedMessagePutSchema = z.object({
  message_id: Id,
  remind_at: Time.nullable().optional(),
  completed_at: Time.nullable().optional(),
  saved_at: Time,
})

export const HiddenPersonPutSchema = z.object({
  hidden_user_id: Id,
})

export const MessageForwardPutSchema = z.object({
  message_id: Id,
  original_message_id: Id,
})

export const TodoPutSchema = z.object({
  message_id: Id,
  // Leave out to ask everyone in the room
  chosen_user_ids: z.array(Id).min(1).max(TODO_CHOSEN_PEOPLE_MAX).nullable().optional(),
  due_at: Time.nullable().optional(),
  needs_hand_in: z.boolean().default(false),
})

// A device changes a task's due date, or closes it
export const TodoPatchSchema = z.object({
  due_at: Time.nullable().optional(),
  closed_at: Time.nullable().optional(),
})

export const TodoResponsePutSchema = z.object({
  todo_id: Id,
  thread_user_id: Id,
  submitted_at: Time,
})

export const TodoReviewPutSchema = z.object({
  todo_id: Id,
  thread_user_id: Id,
  verdict: z.enum(TodoReviewVerdict),
  reviewed_at: Time,
})

export const ScheduledMessagePutSchema = z.object({
  room_id: Id,
  content: z.string().min(1).max(MESSAGE_CONTENT_MAX_LENGTH),
  reply_to_message_id: Id.nullable().optional(),
  thread_id: Id.nullable().optional(),
  send_at: Time,
})

// A device changes the text or the time
export const ScheduledMessagePatchSchema = z.object({
  content: z.string().min(1).max(MESSAGE_CONTENT_MAX_LENGTH).optional(),
  send_at: Time.optional(),
})
