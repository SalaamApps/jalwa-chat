import type { AttachmentKind } from '@jalwa/shared/messages'
import { sql } from 'kysely'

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

export type MessageSearch = {
  workspaceId: string
  // From ftsQueryOf
  query: string
  roomId?: string | null
  authorUserId?: string | null
  kind?: AttachmentKind | null
  // Messages in rooms with this label
  roomLabelId?: string | null
}

export type MessageSearchRow = {
  id: string
  room_id: string
  author_user_id: string | null
  thread_id: string | null
  thread_user_id: string | null
  created_at: string | null
  room_name: string | null
  snippet: string
}

// The most results a search shows; a narrower search finds the rest
export const MESSAGE_SEARCH_LIMIT = 50

// A table's name as it goes into SQL, which must be a plain name, as it comes from the app's code, never a person
const tableOf = (table: string) => {
  if (!/^[a-z_]+$/.test(table)) throw new Error(`Not a table name: ${table}`)
  return sql.raw(table)
}

// The filters every search takes, words or none
const filtersOf = (search: MessageSearch) => sql`
    message.deleted_at IS NULL
    AND user_room.workspace_id = ${search.workspaceId}
    AND NOT EXISTS (SELECT 1 FROM hidden_person WHERE hidden_person.hidden_user_id = message.author_user_id)
    AND (${search.roomId ?? null} IS NULL OR message.room_id = ${search.roomId ?? null})
    AND (${search.authorUserId ?? null} IS NULL OR message.author_user_id = ${search.authorUserId ?? null})
    AND (${search.kind ?? null} IS NULL OR EXISTS (
      SELECT 1 FROM attachment WHERE attachment.message_id = message.id AND attachment.kind = ${search.kind ?? null}))
    AND (${search.roomLabelId ?? null} IS NULL OR EXISTS (
      SELECT 1 FROM json_each(user_room.label_ids) WHERE json_each.value = ${search.roomLabelId ?? null}))`

// A word typed as a tag, such as #volcano, finds only messages with that tag, as the index drops the # and finds
// "volcano" too; the query keeps each word's # (ftsQueryOf), so the tags are read back from it, lower-cased
// shortcut: SQLite's lower() folds only A to Z, so #Été doesn't find #été; fold in the app if accented tags matter
const tagsOf = (query: string) => (query.match(/"#[^"]+"\*/g) ?? []).map((phrase) => phrase.slice(1, -2).toLowerCase())

const columns = sql`message.id, message.room_id, message.author_user_id, message.thread_id, message.thread_user_id,
    coalesce(message.created_at, message.client_created_at) AS created_at, user_room.name AS room_name`

/**
 * Messages in a workspace that match a search and its filters, the newest first, each with the words it matched.
 * With no words, such as for everything one person sent, the filters alone choose, and the snippet is the message.
 * `table` is where the messages' rows are kept, as for messageSearchSetupOf. The newest 50 are chosen first, so the
 * snippets are worked out for those alone, as a short word can match nearly every message.
 */
export const selectMessageSearch = (search: MessageSearch, table: string) =>
  search.query
    ? sql<MessageSearchRow>`
  WITH found AS (
    SELECT message_search.rowid AS search_rowid, ${columns}
    FROM message_search
    JOIN ${tableOf(table)} AS kept ON kept.rowid = message_search.rowid AND kept.id = message_search.message_id
    JOIN message ON message.id = message_search.message_id
    JOIN user_room ON user_room.room_id = message.room_id
    WHERE message_search MATCH ${search.query} AND ${filtersOf(search)}
      AND NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(tagsOf(search.query))})
        WHERE instr(lower(message.content), json_each.value) = 0)
    ORDER BY created_at DESC
    LIMIT ${MESSAGE_SEARCH_LIMIT}
  )
  SELECT found.id, found.room_id, found.author_user_id, found.thread_id, found.thread_user_id, found.created_at,
    found.room_name, snippet(message_search, 1, ${MATCH_START}, ${MATCH_END}, '…', 12) AS snippet
  FROM message_search
  JOIN found ON found.search_rowid = message_search.rowid
  WHERE message_search MATCH ${search.query}
  ORDER BY found.created_at DESC`
    : // shortcut: a filter with no words reads every message to choose, which is fine for a phone's few thousand;
      // drive it from an index, such as attachment's for a kind, if it's slow on big histories
      sql<MessageSearchRow>`
  SELECT ${columns}, coalesce(message.content, '') AS snippet
  FROM message
  JOIN user_room ON user_room.room_id = message.room_id
  WHERE ${filtersOf(search)}
  ORDER BY created_at DESC
  LIMIT ${MESSAGE_SEARCH_LIMIT}`

/** Whether a search has anything to look for: words, or a filter on its own. */
export const isMessageSearch = (search: MessageSearch) =>
  Boolean(search.query || search.roomId || search.authorUserId || search.kind || search.roomLabelId)
