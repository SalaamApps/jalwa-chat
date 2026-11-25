import parseJsonColumn from '@jalwa/client/parseJsonColumn'

type Rejection = {
  id: string
  table_name: string
  operation: string
  row_id: string | null
  reason: string
  content: string | null
}

export type NotSent = {
  rejectionId: string
  messageId: string | null
  roomId: string
  text: string
  replyToMessageId: string | null
  reason: string
}

/**
 * The person's messages the server refused, from their rejected writes: which room, what they wrote and why, so each
 * shows as "Not sent" in its room rather than vanishing when PowerSync rolls the row back. Newest first, as they come.
 */
const notSentOf = (rejections: Rejection[]): NotSent[] =>
  rejections.flatMap((rejection) => {
    if (rejection.table_name !== 'message' || rejection.operation !== 'PUT') return []
    // What the phone sent: the message's row, as PowerSync uploads it
    const sent = parseJsonColumn<{
      room_id?: unknown
      content?: unknown
      thread_id?: unknown
      reply_to_message_id?: unknown
    }>(rejection.content, {})
    // A reply in a thread, which may be a private task thread, belongs to its thread, never the room's timeline
    if (typeof sent.room_id !== 'string' || typeof sent.content !== 'string' || sent.thread_id) return []
    return [
      {
        rejectionId: rejection.id,
        messageId: rejection.row_id,
        roomId: sent.room_id,
        text: sent.content,
        replyToMessageId: typeof sent.reply_to_message_id === 'string' ? sent.reply_to_message_id : null,
        reason: rejection.reason,
      },
    ]
  })

export default notSentOf

export type NotSaved = { rejectionId: string; messageId: string; text: string; reason: string }

/**
 * The person's edits the server refused, such as one made after the message was changed elsewhere: which message and
 * what they wrote, so the change isn't lost. An edit sends only what changed, so its room is the message's.
 */
export const editsNotSavedOf = (rejections: Rejection[]): NotSaved[] =>
  rejections.flatMap((rejection) => {
    if (rejection.table_name !== 'message' || rejection.operation !== 'PATCH' || !rejection.row_id) return []
    const sent = parseJsonColumn<{ content?: unknown }>(rejection.content, {})
    if (typeof sent.content !== 'string') return []
    return [{ rejectionId: rejection.id, messageId: rejection.row_id, text: sent.content, reason: rejection.reason }]
  })
