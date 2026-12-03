import { AttachmentKind } from '@jalwa/shared/messages'
import { sql } from 'kysely'

import { filtersOf, hasWords, KINDS_BY_HAS, type MessageSearch, SENT_AT, textMatchesOf } from './messageSearch.ts'

export type FileSearchRow = {
  id: string
  stored_file_id: string
  kind: AttachmentKind
  name: string
  size_bytes: number | null
  duration_ms: number | null
  thumbhash: string | null
  // The message it is on
  message_id: string
  room_id: string
  author_user_id: string | null
  thread_id: string | null
  thread_user_id: string | null
  created_at: string | null
  room_name: string | null
  // Its own name has the words, not only its message's text
  is_name_match: number
}

/**
 * The files on the messages a search's filters pass, whose name has its words, then those whose message does, the
 * newest first in each. With no words, every file there is. `table` is as for selectMessageSearch.
 */
const selectFileSearch = (search: MessageSearch, { table }: { table: string }) => {
  // A voice note's name is the app's own, not one anyone chose
  const isNameMatch = sql`(attachment.kind != ${AttachmentKind.audio} AND ${hasWords(sql`attachment.name`, search.query)})`
  const kinds = search.has && KINDS_BY_HAS[search.has]

  return sql<FileSearchRow>`
  SELECT attachment.id, attachment.stored_file_id, attachment.kind, attachment.name, attachment.size_bytes,
    attachment.duration_ms, attachment.thumbhash, attachment.message_id, message.room_id, message.author_user_id,
    message.thread_id, message.thread_user_id, ${SENT_AT} AS created_at, user_room.name AS room_name,
    ${search.query ? isNameMatch : sql`0`} AS is_name_match
  FROM attachment
  JOIN message ON message.id = attachment.message_id
  JOIN user_room ON user_room.room_id = message.room_id
  WHERE ${filtersOf(search)}
    AND ${kinds ? sql`attachment.kind IN (${sql.join(kinds)})` : sql`1`}
    AND ${search.query ? sql`(${isNameMatch} OR message.id IN (SELECT id FROM (${textMatchesOf(search.query, table)})))` : sql`1`}
  ORDER BY is_name_match DESC, created_at DESC, attachment.position
  LIMIT ${search.limit}`
}

export default selectFileSearch
