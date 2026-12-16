import { MessageRevisionReason } from '@jalwa/shared/messages'

// As GET /workspaces/:id/archive gives them, newest first, 100 at a time
export type ArchiveEntry = {
  id: string
  room_name: string
  author_user_id: string
  content: string
  reason: string
  revised_by_user_id: string | null
  stored_file_ids: string[]
  created_at: string
}

export const ARCHIVE_PAGE_SIZE = 100

/**
 * What happened to the message, for its line in the archive: who deleted it, when that wasn't its author, or what
 * removed it.
 *
 * @example
 * archiveReasonOf({ reason: 'deleted', author_user_id: 'sam', revised_by_user_id: 'adam' }, nameOf) // 'Deleted by Adam'
 */
export const archiveReasonOf = (
  entry: Pick<ArchiveEntry, 'reason' | 'author_user_id' | 'revised_by_user_id'>,
  nameOf: (userId: string) => string,
): string => {
  const bySomeoneElse =
    entry.revised_by_user_id && entry.revised_by_user_id !== entry.author_user_id
      ? ` by ${nameOf(entry.revised_by_user_id)}`
      : ''
  // A reason this app doesn't know yet, from a newer backend, reads as a change
  const reason = Object.values(MessageRevisionReason).find((each: string) => each === entry.reason)
  switch (reason) {
    case MessageRevisionReason.edited:
      return `Edited${bySomeoneElse}`
    case MessageRevisionReason.deleted:
      return `Deleted${bySomeoneElse}`
    case MessageRevisionReason.expired:
      return 'Expired'
    case MessageRevisionReason.roomDeleted:
      return 'Its room was deleted'
    case undefined:
      return 'Changed'
  }
}
