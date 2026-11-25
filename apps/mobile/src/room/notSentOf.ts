import parseJsonColumn from '@jalwa/client/parseJsonColumn'

type Rejection = {
  id: string
  table_name: string
  operation: string
  row_id: string | null
  reason: string
  content: string | null
}

export type NotSent = { rejectionId: string; messageId: string | null; roomId: string; text: string; reason: string }

/**
 * The person's messages the server refused, from their rejected writes: which room, what they wrote and why, so each
 * shows as "Not sent" in its room rather than vanishing when PowerSync rolls the row back. Newest first, as they come.
 */
const notSentOf = (rejections: Rejection[]): NotSent[] =>
  rejections.flatMap((rejection) => {
    if (rejection.table_name !== 'message' || rejection.operation !== 'PUT') return []
    const sent = parseJsonColumn<{ room_id?: unknown; content?: unknown }>(rejection.content, {})
    // Edits and replies in a thread come later; only a new message in a room's own timeline shows here
    if (typeof sent.room_id !== 'string' || typeof sent.content !== 'string') return []
    return [
      {
        rejectionId: rejection.id,
        messageId: rejection.row_id,
        roomId: sent.room_id,
        text: sent.content,
        reason: rejection.reason,
      },
    ]
  })

export default notSentOf
