import type { AttachmentKind } from '@jalwa/shared/messages'
import { type RawBuilder, sql } from 'kysely'

/**
 * What messagePreviewOf needs beyond a message's text, for the message whose id is given: its first file, how many,
 * its poll's question, its event's title and whether it holds a task. Each column is named with the prefix, such as `last_`.
 */
const previewColumnsOf = <Prefix extends string>(messageId: RawBuilder<unknown>, prefix: Prefix) => {
  const first = (column: string) =>
    sql`(SELECT ${sql.ref(column)} FROM attachment WHERE attachment.message_id = ${messageId} ORDER BY position LIMIT 1)`
  return [
    sql<AttachmentKind | null>`${first('kind')}`.as(`${prefix}attachment_kind`),
    sql<number>`(SELECT count(*) FROM attachment WHERE attachment.message_id = ${messageId})`.as(
      `${prefix}attachment_count`,
    ),
    sql<string | null>`${first('name')}`.as(`${prefix}attachment_name`),
    sql<number | null>`${first('duration_ms')}`.as(`${prefix}attachment_duration_ms`),
    sql<string | null>`(SELECT question FROM poll WHERE poll.message_id = ${messageId})`.as(`${prefix}poll_question`),
    sql<string | null>`(SELECT title FROM calendar_event WHERE calendar_event.message_id = ${messageId})`.as(
      `${prefix}event_title`,
    ),
    sql<number>`EXISTS (SELECT 1 FROM todo WHERE todo.message_id = ${messageId})`.as(`${prefix}has_task`),
  ] as const
}

export default previewColumnsOf
