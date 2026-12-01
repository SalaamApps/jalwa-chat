import { hashtagsOf } from '@jalwa/shared/formatting'
import { type Kysely, sql } from 'kysely'

import type { Database } from '../schema.ts'

// Enough recent messages to suggest from; older tags come back once someone uses them again
const TAGGED_MESSAGES_MAX = 200

/**
 * The text of a workspace's newest messages with a # followed by `tagStart`, such as "volc", for tagsSuggestedFrom.
 * Messages of hidden people are left out.
 */
// shortcut: reads every message in the workspace to choose, fine for a phone's few thousand; drive it from the search
// index if suggestions are slow on big histories
const selectTaggedMessages = (
  db: Kysely<Database>,
  { workspaceId, tagStart }: { workspaceId: string; tagStart: string },
) =>
  db
    .selectFrom('message')
    .select('content')
    .where('workspace_id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .where(sql<boolean>`instr(lower(content), ${`#${tagStart.toLowerCase()}`}) > 0`)
    .where(
      sql<boolean>`NOT EXISTS (SELECT 1 FROM hidden_person WHERE hidden_person.hidden_user_id = message.author_user_id)`,
    )
    .orderBy(sql`coalesce(created_at, client_created_at)`, 'desc')
    .limit(TAGGED_MESSAGES_MAX)

export default selectTaggedMessages

/**
 * The tags in messages that start with `tagStart`, ignoring case, each once as last written, the most recently used
 * first. `contents` come newest first, as selectTaggedMessages gives them.
 */
export const tagsSuggestedFrom = (contents: (string | null)[], tagStart: string): string[] => {
  const start = tagStart.toLowerCase()
  const tagsByLowerCase = new Map<string, string>()
  for (const content of contents) {
    for (const tag of hashtagsOf(content ?? '')) {
      const lowerCase = tag.toLowerCase()
      if (lowerCase.startsWith(start) && !tagsByLowerCase.has(lowerCase)) tagsByLowerCase.set(lowerCase, tag)
    }
  }
  return [...tagsByLowerCase.values()]
}
