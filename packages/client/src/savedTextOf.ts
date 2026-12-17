import messagePreviewOf from './messagePreviewOf.ts'
import type { SavedMessageRow } from './queries/selectSavedMessages.ts'

// A message saved but no longer on the device, such as after leaving its room
export const isGone = (saved: SavedMessageRow) => !saved.is_on_device

/** A saved message in a line, as the Saved and Reminders lists show it, saying when it has gone or was deleted. */
const savedTextOf = (saved: SavedMessageRow, nameOf: (userId: string) => string) => {
  if (isGone(saved)) return 'The message is no longer on this device.'
  if (saved.deleted_at) return 'This message was deleted.'
  const preview = messagePreviewOf(
    {
      content: saved.content,
      attachmentKind: saved.attachment_kind,
      attachmentCount: saved.attachment_count,
      attachmentName: saved.attachment_name,
      attachmentDurationMs: saved.attachment_duration_ms,
      pollQuestion: saved.poll_question,
      eventTitle: saved.event_title,
      hasTask: Boolean(saved.has_task),
    },
    nameOf,
  )
  return preview || 'A message'
}

export default savedTextOf
