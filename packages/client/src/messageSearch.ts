import { MENTION_ALL, MENTION_IMPORTANT } from '@jalwa/shared/mentions'
import { AttachmentKind } from '@jalwa/shared/messages'
import { type RawBuilder, sql } from 'kysely'

import previewColumnsOf from './queries/previewColumns.ts'

/**
 * Full-text search over the messages on the device, with SQLite's FTS5, as PowerSync's own guide sets it up: an index
 * keyed by the rowid of the table PowerSync keeps the rows in, kept current by triggers on it, so synced messages and
 * the person's own are found alike. `table` is that table, and `valueOf` reads a column of its row: PowerSync keeps
 * each row as JSON in `data`.
 *
 * Sync writes a changed row with REPLACE INTO, which gives it a new rowid and fires no delete trigger for the old
 * one, so the old words stay in the index under the old rowid. A search joins back to the row by rowid and id
 * together, so they never match, and the app empties them out on opening (messageSearchRebuildOf).
 */
export const messageSearchSetupOf = ({
  table,
  valueOf,
}: {
  table: string
  valueOf: (row: string, column: string) => string
}) => [
  // Accents and case fold away, so "cafe" finds "Café". @ and - are part of a word, so a mention such as <@3fa8…> or
  // <@all> is one word starting with @, which typed words never match.
  // shortcut: a hyphened word is one word, so "off" doesn't find "kick-off"; index both forms if people miss them
  `CREATE VIRTUAL TABLE IF NOT EXISTS message_search USING fts5(message_id UNINDEXED, content, tokenize = "unicode61 remove_diacritics 2 tokenchars '@-'")`,
  `CREATE TRIGGER IF NOT EXISTS message_search_insert AFTER INSERT ON ${table} BEGIN
    INSERT INTO message_search (rowid, message_id, content) VALUES (NEW.rowid, NEW.id, ${valueOf('NEW', 'content')});
  END`,
  `CREATE TRIGGER IF NOT EXISTS message_search_update AFTER UPDATE ON ${table} BEGIN
    UPDATE message_search SET content = ${valueOf('NEW', 'content')} WHERE rowid = NEW.rowid;
  END`,
  `CREATE TRIGGER IF NOT EXISTS message_search_delete AFTER DELETE ON ${table} BEGIN
    DELETE FROM message_search WHERE rowid = OLD.rowid;
  END`,
  // Filled from what is there the first time; the app checks it against the messages after (messageSearchRebuildOf)
  `INSERT INTO message_search (rowid, message_id, content)
    SELECT rowid, id, ${valueOf(table, 'content')} FROM ${table} WHERE NOT EXISTS (SELECT 1 FROM message_search)`,
]

// Where PowerSync keeps the messages on a device: their rows in ps_data__message, each as JSON in its data column
export const POWERSYNC_MESSAGES = {
  table: 'ps_data__message',
  valueOf: (row: string, column: string) =>
    `json_extract(${row === 'ps_data__message' ? 'data' : `${row}.data`}, '$.${column}')`,
}

/** Puts the index right when it has drifted from the messages, such as after a restore: empties and fills it. */
export const messageSearchRebuildOf = ({
  table,
  valueOf,
}: {
  table: string
  valueOf: (row: string, column: string) => string
}) => [
  `DELETE FROM message_search`,
  `INSERT INTO message_search (rowid, message_id, content) SELECT rowid, id, ${valueOf(table, 'content')} FROM ${table}`,
]

/**
 * What someone typed as an FTS5 query: each word as a phrase, so punctuation can't break the query, and as a prefix,
 * so results come while typing. Every word must be there. A tag keeps its #, so the search finds it as a tag. Empty
 * when there is nothing to search for.
 *
 * @example
 * ftsQueryOf('hand in vol') // '"hand"* "in"* "vol"*'
 */
export const ftsQueryOf = (text: string) =>
  text
    .split(/\s+/)
    .map((word) => word.replace(/["*^]/g, '').trim())
    .filter(Boolean)
    .map((word) => `"${word}"*`)
    .join(' ')

// The marks around matched words in a result's snippet, which the app draws in bold
export const MATCH_START = '\u0002'
export const MATCH_END = '\u0003'

// What a message holds, to search for. Photos takes in videos
export type SearchHas = 'photos' | 'files' | 'voice' | 'links' | 'polls'

// Only messages that mention the person, or only those they saved
export type SearchOnly = 'mentions' | 'saved'

export type MessageSearch = {
  workspaceId: string
  // Whose search it is, for their mentions
  userId: string
  // From ftsQueryOf
  query: string
  authorUserId?: string | null
  roomId?: string | null
  has?: SearchHas | null
  // ISO times, from the first to just before the second
  since?: string | null
  until?: string | null
  // Messages in rooms with this label
  roomLabelId?: string | null
  only?: SearchOnly | null
  // The most to find, the newest first
  limit: number
}

export type MessageSearchRow = {
  id: string
  room_id: string
  author_user_id: string | null
  thread_id: string | null
  thread_user_id: string | null
  created_at: string | null
  room_name: string | null
  // The matched words and those around them, or the whole text when no words were searched for
  snippet: string
  // What messagePreviewOf needs, for a message with no text
  attachment_kind: AttachmentKind | null
  attachment_count: number
  attachment_name: string | null
  attachment_duration_ms: number | null
  poll_question: string | null
  event_title: string | null
  has_task: number
}

export const KINDS_BY_HAS: Partial<Record<SearchHas, AttachmentKind[]>> = {
  photos: [AttachmentKind.image, AttachmentKind.video],
  files: [AttachmentKind.file],
  voice: [AttachmentKind.audio],
}

// A table's name as it goes into SQL, which must be a plain name, as it comes from the app's code, never a person
const tableOf = (table: string) => {
  if (!/^[a-z_]+$/.test(table)) throw new Error(`Not a table name: ${table}`)
  return sql.raw(table)
}

export const SENT_AT = sql`coalesce(message.created_at, message.client_created_at)`

// Passes everything when the filter isn't set
const when = <Value>(value: Value | null | undefined, condition: (value: Value) => RawBuilder<unknown>) =>
  value === null || value === undefined ? sql`1` : condition(value)

const hasConditionOf = (has: SearchHas) => {
  if (has === 'links') return sql`(instr(message.content, 'https://') > 0 OR instr(message.content, 'http://') > 0)`
  if (has === 'polls') return sql`EXISTS (SELECT 1 FROM poll WHERE poll.message_id = message.id)`
  return sql`EXISTS (SELECT 1 FROM attachment
    WHERE attachment.message_id = message.id AND attachment.kind IN (${sql.join(KINDS_BY_HAS[has] ?? [])}))`
}

const onlyConditionOf = (only: SearchOnly, userId: string) => {
  // A message with a reminder is in Reminders, not Saved
  if (only === 'saved') {
    return sql`EXISTS (SELECT 1 FROM saved_message
      WHERE saved_message.message_id = message.id AND saved_message.remind_at IS NULL)`
  }
  const tokens = [`<@${userId}>`, MENTION_ALL, MENTION_IMPORTANT]
  return sql`message.author_user_id != ${userId}
    AND (${sql.join(
      tokens.map((token) => sql`instr(lower(message.content), ${token}) > 0`),
      sql` OR `,
    )})`
}

/** The filters every search takes, words or none, over the `message` and `user_room` it joins. */
export const filtersOf = (search: MessageSearch) => sql`
    message.deleted_at IS NULL
    AND user_room.workspace_id = ${search.workspaceId}
    AND NOT EXISTS (SELECT 1 FROM hidden_person WHERE hidden_person.hidden_user_id = message.author_user_id)
    AND ${when(search.roomId, (roomId) => sql`message.room_id = ${roomId}`)}
    AND ${when(search.authorUserId, (authorUserId) => sql`message.author_user_id = ${authorUserId}`)}
    AND ${when(search.has, hasConditionOf)}
    AND ${when(search.since, (since) => sql`${SENT_AT} >= ${since}`)}
    AND ${when(search.until, (until) => sql`${SENT_AT} < ${until}`)}
    AND ${when(
      search.roomLabelId,
      (labelId) => sql`EXISTS (SELECT 1 FROM json_each(user_room.label_ids) WHERE json_each.value = ${labelId})`,
    )}
    AND ${when(search.only, (only) => onlyConditionOf(only, search.userId))}`

// The words typed, lower-cased, read back from their query
const wordsOf = (query: string) => (query.match(/"[^"]+"\*/g) ?? []).map((phrase) => phrase.slice(1, -2).toLowerCase())

/** Whether a text outside the index, such as a file's name, has every word, anywhere in it. */
// shortcut: SQLite's lower() folds only A to Z, so "cafe" doesn't find "Café"; index these texts too if accented names
// matter
export const hasWords = (text: RawBuilder<unknown>, query: string) => sql`
  NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(wordsOf(query))}) WHERE instr(lower(${text}), json_each.value) = 0)`

/**
 * The messages whose text has a query's words, with each one's row in the index. The index drops a tag's # and finds
 * "volcano" for #volcano too, so a word typed as a tag must be in the text as one.
 */
// shortcut: an accented tag matches only in the same case, as hasWords folds A to Z alone
export const textMatchesOf = (query: string, table: string) => sql`
  SELECT message_search.message_id AS id, message_search.rowid AS search_rowid
  FROM message_search
  JOIN ${tableOf(table)} AS kept ON kept.rowid = message_search.rowid AND kept.id = message_search.message_id
  WHERE message_search MATCH ${query}
    AND NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(wordsOf(query).filter((word) => word.startsWith('#')))})
      WHERE instr(lower(message_search.content), json_each.value) = 0)`

/**
 * Messages in a workspace that match a search and its filters, the newest first, each with the words it matched: in
 * its text, its poll's question or its event's title. With no words, such as for everything one person sent, the filters alone
 * choose. `areTasks` picks between the messages that are tasks and all the others. `table` is where the messages' rows
 * are kept, as for messageSearchSetupOf. The newest are chosen first, so the snippets are worked out for those alone,
 * as a short word can match nearly every message.
 */
export const selectMessageSearch = (
  search: MessageSearch,
  { areTasks, table }: { areTasks: boolean; table: string },
) => {
  const { query } = search
  const matched = sql`(${textMatchesOf(query, table)}
      UNION ALL
      SELECT poll.message_id, NULL FROM poll WHERE ${hasWords(sql`poll.question`, query)}
        AND poll.message_id NOT IN (SELECT id FROM (${textMatchesOf(query, table)}))
      UNION ALL
      -- An event's message has no text of its own, so its title can't match twice
      SELECT calendar_event.message_id, NULL FROM calendar_event WHERE ${hasWords(sql`calendar_event.title`, query)}) AS matched
    JOIN message ON message.id = matched.id`
  // Materialised, as SQLite otherwise runs the whole match again for each result
  const snippets = sql`, snippets AS MATERIALIZED (
    SELECT rowid AS search_rowid, snippet(message_search, 1, ${MATCH_START}, ${MATCH_END}, '…', 12) AS snippet
    FROM message_search
    WHERE message_search MATCH ${query} AND rowid IN (SELECT search_rowid FROM found)
  )`

  // shortcut: a filter with no words reads every message to choose, which is fine for a phone's few thousand; drive it
  // from an index, such as attachment's for a kind, if it's slow on big histories
  return sql<MessageSearchRow>`
  WITH found AS MATERIALIZED (
    SELECT message.id, message.room_id, message.author_user_id, message.thread_id, message.thread_user_id,
      message.content, ${SENT_AT} AS created_at, user_room.name AS room_name,
      ${query ? sql`matched.search_rowid` : sql`NULL`} AS search_rowid
    FROM ${query ? matched : sql`message`}
    JOIN user_room ON user_room.room_id = message.room_id
    WHERE ${filtersOf(search)}
      AND ${areTasks ? sql`` : sql`NOT`} EXISTS (SELECT 1 FROM todo WHERE todo.message_id = message.id)
    ORDER BY created_at DESC
    LIMIT ${search.limit}
  )${query ? snippets : sql``}
  SELECT found.id, found.room_id, found.author_user_id, found.thread_id, found.thread_user_id, found.created_at,
    found.room_name, coalesce(${query ? sql`snippets.snippet, ` : sql``}found.content, '') AS snippet,
    ${sql.join(previewColumnsOf(sql`found.id`, ''))}
  FROM found ${query ? sql`LEFT JOIN snippets ON snippets.search_rowid = found.search_rowid` : sql``}
  ORDER BY found.created_at DESC`
}
